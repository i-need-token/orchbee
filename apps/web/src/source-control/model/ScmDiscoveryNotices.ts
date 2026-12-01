import {
	resolveOrchbeeLocale,
	sourceControlMessages,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';

import {
	fileNameComparer,
	filePathChild,
	type FilePathRules,
	type FileRecordStorage,
	type FileRoot,
	type FileWorkspaceSession,
	type GitSummary,
} from '../../file-session';
import { readSetting, type UserSettingsControl, type UserSettingsState } from '../../user-settings';
import { GIT_DOWNLOADS, GIT_SAFE_DIRECTORY_HELP } from '../constants/git-pages';
import type {
	SourceControlNotifications,
	SourceControlQuickInput,
	SourceControlTextFiles,
} from '../types/source-control-ports';
import { ignoreScmPaths } from '../utils/ignoreScmPaths';
import { markRepositoriesSafe } from '../utils/markRepositoriesSafe';
import { tellGitFailure } from '../utils/tellGitFailure';
import { scmRepositoryPickEntries } from './scmRepositoryPickEntries';
import {
	isSourceControlQuestionAnswered,
	keepSourceControlQuestionAnswered,
	type SourceControlQuestion,
} from './source-control-questions-storage';

/** What the notices told in the window's run, which outlives each session they follow. */
interface ScmNoticeMemory {
	/** The warnings answered Don't Show Again, which the storage may not keep. */
	readonly answered: Set<SourceControlQuestion>;
	/** Each Workspace's repositories the run warned had too many changes. */
	readonly limits: Map<string, Set<string>>;
	/** Machines whose missing Git the run warned about. */
	readonly missingGit: Set<string>;
	/** Machines whose old Git the run warned about. */
	readonly oldGit: Set<string>;
	/** Each Workspace's parent repositories the run asked about, or opened for Always. */
	readonly parents: Map<string, Set<string>>;
	/** Each Workspace's repositories the run warned had too many submodules. */
	readonly submodules: Map<string, Set<string>>;
	/** Each Workspace's unsafe repositories the run told of. */
	readonly unsafe: Map<string, Set<string>>;
}

interface ScmDiscoveryNoticesOptions {
	/** The window's current locale, read each time a notice shows. */
	readonly intl: () => IntlShape;
	readonly memory: ScmNoticeMemory;
	readonly notifications: SourceControlNotifications;
	/** Opens a page in the person's browser; without it no card offers one. */
	readonly openExternal: () => ((target: string) => void) | undefined;
	readonly quickInput: SourceControlQuickInput;
	readonly session: FileWorkspaceSession;
	/** The user's settings; without them each keeps its default, and an answer lasts for the run. */
	readonly settings: UserSettingsControl | undefined;
	/** Where the old Git warnings' Don't Show Again is kept; without it, only the run remembers it. */
	readonly storage: FileRecordStorage | undefined;
	/** The overlay's text editors, where the too-many-changes warning adds to `.gitignore`. */
	readonly textFiles: SourceControlTextFiles;
}

/** A warning that a machine's Git is too old. */
interface ScmOldGitWarning {
	readonly message: MessageDescriptor;
	readonly question: SourceControlQuestion;
}

/** A folder that the too-many-changes warning offers to ignore. */
interface ScmHugeFolder {
	readonly path: string;
	readonly rules: FilePathRules;
}

/** The root and the rules of the machine holding it. */
interface ScmRootSnapshot {
	readonly root: FileRoot;
	readonly rules: FilePathRules;
}

type ScmSettingsSnapshot = UserSettingsState['snapshot'];

/** The folder VS Code's Git knows to grow huge. */
const HUGE_FOLDER = 'node_modules';

/** The submodules of a repository that open with it, as VS Code's `git.detectSubmodulesLimit`. */
const OPENED_SUBMODULES = 10;

/** VS Code's warning of a Git with that version on that system; null where it has none. */
function oldGitWarning(version: string, os: FilePathRules['os']): ScmOldGitWarning | null {
	if (/^[01]\./u.test(version)) {
		return { message: sourceControlMessages.noticeLegacyGit, question: 'legacy-git' };
	}
	if (os === 'windows' && /^2\.2[56]\./u.test(version)) {
		return { message: sourceControlMessages.noticeWindowsGit, question: 'windows-git' };
	}
	return null;
}

function remembered(memory: Map<string, Set<string>>, workspaceId: string): Set<string> {
	let paths = memory.get(workspaceId);
	if (paths === undefined) {
		paths = new Set();
		memory.set(workspaceId, paths);
	}
	return paths;
}

/**
 * What VS Code's Git tells on its own about one session's Workspace: whether to open the Git
 * repositories found above its root, that repositories beside the open ones are unsafe, that a
 * repository has too many changes for a whole status or too many submodules to open each, that the
 * machine has no Git, which VS Code tells only when an open folder is a Git repository, and that its
 * Git is old. Each is told once in the window's run, and only once the settings file arrives, so an
 * answer it holds stands: Never and Always answer the question for good, Always also opening every
 * repository found later, and Don't Show Again ends its warning. Yes and Manage Unsafe Repositories
 * list the repositories to pick from, as the welcome's buttons do. Leaving the Workspace withdraws
 * what was not answered, which its next session tells again.
 */
export class ScmDiscoveryNotices {
	/** A run's memory, which every session's notices in the window share. */
	static createMemory(): ScmNoticeMemory {
		return {
			answered: new Set(),
			limits: new Map(),
			missingGit: new Set(),
			oldGit: new Set(),
			parents: new Map(),
			submodules: new Map(),
			unsafe: new Map(),
		};
	}

	/** Ends the notices' cards, pick and requests once the presenter ends. */
	readonly #abort = new AbortController();
	/** Whether this session's missing Git was looked into. */
	#gitReviewed = false;
	readonly #intl: () => IntlShape;
	readonly #memory: ScmNoticeMemory;
	readonly #notifications: SourceControlNotifications;
	readonly #openExternal: () => ((target: string) => void) | undefined;
	/** The parent repositories the open question covers, which a withdrawal leaves unasked. */
	#parentQuestion: Set<string> | null = null;
	readonly #quickInput: SourceControlQuickInput;
	readonly #session: FileWorkspaceSession;
	readonly #settings: UserSettingsControl | undefined;
	readonly #storage: FileRecordStorage | undefined;
	#summary: GitSummary | null = null;
	readonly #textFiles: SourceControlTextFiles;
	/** The unsafe repositories the open card covers, which a withdrawal leaves untold. */
	#unsafeCard: Set<string> | null = null;
	readonly #unsubscribe: readonly (() => void)[];
	/** Whether the version of this session's Git was looked into. */
	#versionReviewed = false;

	constructor({
		intl,
		memory,
		notifications,
		openExternal,
		quickInput,
		session,
		settings,
		storage,
		textFiles,
	}: ScmDiscoveryNoticesOptions) {
		this.#intl = intl;
		this.#memory = memory;
		this.#notifications = notifications;
		this.#openExternal = openExternal;
		this.#quickInput = quickInput;
		this.#session = session;
		this.#settings = settings;
		this.#storage = storage;
		this.#textFiles = textFiles;
		this.#unsubscribe = [
			session.git.subscribe((event) => {
				if (event.kind !== 'summary') return;
				this.#summary = event.summary;
				this.#review();
			}),
			settings?.subscribe(() => this.#review()) ?? (() => undefined),
		];
	}

	dispose(): void {
		if (this.#abort.signal.aborted) return;
		this.#abort.abort();
		for (const unsubscribe of this.#unsubscribe) unsubscribe();
	}

	#review(): void {
		const summary = this.#summary;
		if (this.#abort.signal.aborted || summary === null) return;
		const snapshot = this.#settings?.getSnapshot().snapshot ?? null;
		if (this.#settings !== undefined && snapshot === null) return;
		this.#reviewGit(summary, snapshot);
		this.#reviewVersion(summary);
		this.#reviewParents(summary, snapshot);
		this.#reviewUnsafe(summary, snapshot);
		this.#reviewLimits(summary, snapshot);
		this.#reviewSubmodules(summary);
	}

	#reviewGit(summary: GitSummary, snapshot: ScmSettingsSnapshot): void {
		if (summary.git.state !== 'missing' || this.#gitReviewed) return;
		this.#gitReviewed = true;
		if (readSetting(snapshot, 'git.ignore_missing_git_warning')) return;
		if (!this.#memory.missingGit.has(this.#session.machine)) void this.#warnMissingGit();
	}

	async #warnMissingGit(): Promise<void> {
		const signal = this.#abort.signal;
		const { tree } = this.#session;
		const place = await this.#rootSnapshot(signal);
		if (place?.root.state !== 'present') return;
		const gitPath = filePathChild(place.root.path, '.git', place.rules);
		const stat = await tree.stat([gitPath], signal);
		if (stat.kind !== 'ok' || stat.value[0]?.kind !== 'entry') return;
		const ended = await this.#warnGit(this.#memory.missingGit, place.rules.os, {
			download: sourceControlMessages.noticeDownloadGit,
			message: this.#intl().formatMessage(sourceControlMessages.noticeMissingGit),
		});
		if (ended) void this.#settings?.set('git.ignore_missing_git_warning', true);
	}

	#reviewVersion({ git: { version } }: GitSummary): void {
		if (version === null || this.#versionReviewed) return;
		this.#versionReviewed = true;
		void this.#warnOldGit(version);
	}

	async #warnOldGit(version: string): Promise<void> {
		const place = await this.#rootSnapshot(this.#abort.signal);
		if (place === null) return;
		const { os } = place.rules;
		const warning = oldGitWarning(version, os);
		if (warning === null) return;
		const { message, question } = warning;
		const { answered, oldGit } = this.#memory;
		if (answered.has(question) || isSourceControlQuestionAnswered(this.#storage, question)) return;
		const ended = await this.#warnGit(oldGit, os, {
			download: sourceControlMessages.noticeUpdateGit,
			message: this.#intl().formatMessage(message, { version }),
		});
		if (!ended) return;
		answered.add(question);
		keepSourceControlQuestionAnswered(this.#storage, question);
	}

	/**
	 * Warns of the machine's Git unless the run did, offering Git's download page for its system;
	 * whether Don't Show Again ended the warning.
	 */
	async #warnGit(
		warned: Set<string>,
		os: FilePathRules['os'],
		{ download, message }: { readonly download: MessageDescriptor; readonly message: string },
	): Promise<boolean> {
		const signal = this.#abort.signal;
		const { machine } = this.#session;
		if (signal.aborted || warned.has(machine)) return false;
		warned.add(machine);
		const intl = this.#intl();
		const dontShowAgain = intl.formatMessage(sourceControlMessages.noticeDontShowAgain);
		const buttons =
			this.#openExternal() === undefined
				? [dontShowAgain]
				: [intl.formatMessage(download), dontShowAgain];
		const outcome = await this.#notifications.notify({
			buttons,
			message,
			severity: 'warning',
			signal,
		});
		if (signal.aborted) {
			warned.delete(machine);
			return false;
		}
		if (outcome.kind !== 'chosen') return false;
		if (outcome.index === buttons.length - 1) return true;
		this.#openExternal()?.(GIT_DOWNLOADS[os]);
		return false;
	}

	#reviewParents(summary: GitSummary, snapshot: ScmSettingsSnapshot): void {
		const choice = readSetting(snapshot, 'git.open_repository_in_parent_folders');
		if (choice === 'never') return;
		const asked = remembered(this.#memory.parents, this.#session.workspaceId);
		const unseen = summary.candidates.filter((candidate) => !asked.has(candidate));
		if (unseen.length === 0) return;
		for (const candidate of unseen) asked.add(candidate);
		if (choice === 'always') {
			void this.#open(unseen);
			return;
		}
		// The open question's Yes lists every candidate, these as well.
		const question = this.#parentQuestion;
		if (question === null) void this.#askParents(new Set(unseen));
		else for (const candidate of unseen) question.add(candidate);
	}

	async #askParents(covered: Set<string>): Promise<void> {
		this.#parentQuestion = covered;
		const signal = this.#abort.signal;
		const intl = this.#intl();
		const outcome = await this.#notifications.notify({
			buttons: [
				intl.formatMessage(sourceControlMessages.noticeParentYes),
				intl.formatMessage(sourceControlMessages.noticeParentAlways),
				intl.formatMessage(sourceControlMessages.noticeParentNever),
			],
			message: intl.formatMessage(sourceControlMessages.noticeParentRepositories, {
				count: this.#summary?.candidates.length ?? covered.size,
			}),
			severity: 'info',
			signal,
		});
		this.#parentQuestion = null;
		if (signal.aborted) {
			const asked = remembered(this.#memory.parents, this.#session.workspaceId);
			for (const candidate of covered) asked.delete(candidate);
			return;
		}
		if (outcome.kind !== 'chosen') return;
		const candidates = this.#summary?.candidates ?? [];
		if (outcome.index === 0) {
			await this.#open(
				await this.#pick(candidates, {
					placeholder: sourceControlMessages.parentRepositoriesPlaceholder,
					title: sourceControlMessages.parentRepositoriesTitle,
				}),
			);
			return;
		}
		const always = outcome.index === 1;
		void this.#settings?.set('git.open_repository_in_parent_folders', always ? 'always' : 'never');
		if (always) await this.#open(candidates);
	}

	/** VS Code's repository picker, which resolves to the repositories picked; none when dismissed. */
	async #pick(
		repositories: readonly string[],
		words: { readonly placeholder: MessageDescriptor; readonly title: MessageDescriptor },
	): Promise<readonly string[]> {
		const signal = this.#abort.signal;
		const place = repositories.length === 0 ? null : await this.#rootSnapshot(signal);
		if (place === null) return [];
		const intl = this.#intl();
		const outcome = await this.#quickInput.pick({
			entries: scmRepositoryPickEntries(repositories, {
				allLabel: intl.formatMessage(sourceControlMessages.repositoryPickerAll),
				compareNames: fileNameComparer(resolveOrchbeeLocale([intl.locale])),
				separator: place.rules.separator,
			}),
			placeholder: intl.formatMessage(words.placeholder),
			signal,
			title: intl.formatMessage(words.title),
		});
		return outcome.kind === 'accepted' ? outcome.value : [];
	}

	/** Admits each repository's working tree, telling the first refusal as Git's failures are told. */
	async #open(repositories: readonly string[]): Promise<void> {
		const signal = this.#abort.signal;
		for (const repository of repositories) {
			const result = await this.#session.grants.consentRepository(repository, signal);
			if (result.kind === 'ok') continue;
			const { workspaceId } = this.#session;
			tellGitFailure(this.#notifications, this.#intl(), workspaceId, result.error);
			return;
		}
	}

	#reviewUnsafe(summary: GitSummary, snapshot: ScmSettingsSnapshot): void {
		// Without another repository the welcome says it, and the question about parents goes first.
		if (summary.repositories.length === 0) return;
		const choice = readSetting(snapshot, 'git.open_repository_in_parent_folders');
		if (choice === 'prompt' && summary.candidates.length > 0) return;
		const told = remembered(this.#memory.unsafe, this.#session.workspaceId);
		const unseen = summary.unsafe.filter((repository) => !told.has(repository));
		if (unseen.length === 0) return;
		for (const repository of unseen) told.add(repository);
		// The open card's Manage lists every unsafe repository, these as well.
		const card = this.#unsafeCard;
		if (card === null) void this.#tellUnsafe(new Set(unseen));
		else for (const repository of unseen) card.add(repository);
	}

	async #tellUnsafe(covered: Set<string>): Promise<void> {
		this.#unsafeCard = covered;
		const signal = this.#abort.signal;
		const intl = this.#intl();
		const manage = intl.formatMessage(sourceControlMessages.unsafeRepositoriesTitle);
		const outcome = await this.#notifications.notify({
			buttons:
				this.#openExternal() === undefined
					? [manage]
					: [manage, intl.formatMessage(sourceControlMessages.noticeLearnMore)],
			message: intl.formatMessage(sourceControlMessages.noticeUnsafeRepositories, {
				count: this.#summary?.unsafe.length ?? covered.size,
			}),
			severity: 'error',
			signal,
		});
		this.#unsafeCard = null;
		if (signal.aborted) {
			const told = remembered(this.#memory.unsafe, this.#session.workspaceId);
			for (const repository of covered) told.delete(repository);
			return;
		}
		if (outcome.kind !== 'chosen') return;
		if (outcome.index > 0) {
			this.#openExternal()?.(GIT_SAFE_DIRECTORY_HELP);
			return;
		}
		const chosen = await this.#pick(this.#summary?.unsafe ?? [], {
			placeholder: sourceControlMessages.unsafeRepositoriesPlaceholder,
			title: sourceControlMessages.unsafeRepositoriesTitle,
		});
		const error = await markRepositoriesSafe(this.#session, chosen, signal);
		if (error !== null) {
			tellGitFailure(this.#notifications, this.#intl(), this.#session.workspaceId, error);
		}
	}

	#reviewLimits(summary: GitSummary, snapshot: ScmSettingsSnapshot): void {
		if (readSetting(snapshot, 'git.ignore_limit_warning')) return;
		const warned = remembered(this.#memory.limits, this.#session.workspaceId);
		for (const { repository, truncated } of summary.repositories) {
			if (!truncated || warned.has(repository)) continue;
			warned.add(repository);
			void this.#warnLimit(repository);
		}
	}

	async #warnLimit(repository: string): Promise<void> {
		const signal = this.#abort.signal;
		const folder = await this.#hugeFolder(repository, signal);
		const intl = this.#intl();
		const answers = (
			folder === null
				? [sourceControlMessages.noticeOk]
				: [sourceControlMessages.noticeIgnoreYes, sourceControlMessages.noticeIgnoreNo]
		).map((answer) => intl.formatMessage(answer));
		const outcome = await this.#notifications.notify({
			buttons: [...answers, intl.formatMessage(sourceControlMessages.noticeDontShowAgain)],
			message:
				folder === null
					? intl.formatMessage(sourceControlMessages.noticeTooManyChanges, { path: repository })
					: intl.formatMessage(sourceControlMessages.noticeTooManyChangesIgnore, {
							folder: HUGE_FOLDER,
							path: repository,
						}),
			severity: 'warning',
			signal,
		});
		if (signal.aborted) {
			remembered(this.#memory.limits, this.#session.workspaceId).delete(repository);
			return;
		}
		if (outcome.kind !== 'chosen') return;
		if (outcome.index === answers.length) {
			void this.#settings?.set('git.ignore_limit_warning', true);
		} else if (folder !== null && outcome.index === 0) {
			await this.#ignore(repository, folder);
		}
	}

	#reviewSubmodules(summary: GitSummary): void {
		const warned = remembered(this.#memory.submodules, this.#session.workspaceId);
		for (const { repository, submodules } of summary.repositories) {
			const count = submodules?.count ?? 0;
			if (count <= OPENED_SUBMODULES || warned.has(repository)) continue;
			warned.add(repository);
			void this.#warnSubmodules(repository, count);
		}
	}

	async #warnSubmodules(repository: string, count: number): Promise<void> {
		const signal = this.#abort.signal;
		await this.#notifications.notify({
			message: this.#intl().formatMessage(sourceControlMessages.noticeSubmodules, {
				count,
				limit: OPENED_SUBMODULES,
				path: repository,
			}),
			severity: 'warning',
			signal,
		});
		if (signal.aborted) {
			remembered(this.#memory.submodules, this.#session.workspaceId).delete(repository);
		}
	}

	/** The repository's `node_modules`, where it holds one that it does not ignore. */
	async #hugeFolder(repository: string, signal: AbortSignal): Promise<ScmHugeFolder | null> {
		const { git, tree } = this.#session;
		const place = await this.#rootSnapshot(signal);
		if (place === null) return null;
		const path = filePathChild(repository, HUGE_FOLDER, place.rules);
		const stat = await tree.stat([path], signal);
		if (stat.kind !== 'ok' || stat.value[0]?.kind !== 'entry') return null;
		const ignored = await git.checkIgnore({ paths: [path], repository }, signal);
		return ignored.kind === 'ok' && ignored.value.length === 0
			? { path, rules: place.rules }
			: null;
	}

	async #ignore(repository: string, { path, rules }: ScmHugeFolder): Promise<void> {
		const written = await ignoreScmPaths(
			{ signal: this.#abort.signal, source: 'button' },
			{ paths: [path], repository, rules, session: this.#session, textFiles: this.#textFiles },
		);
		if (written.kind === 'ok') return;
		const { workspaceId } = this.#session;
		tellGitFailure(this.#notifications, this.#intl(), workspaceId, written.error);
	}

	/** The root stream's first snapshot, after which the stream ends; null once `signal` aborts. */
	#rootSnapshot(signal: AbortSignal): Promise<ScmRootSnapshot | null> {
		if (signal.aborted) return Promise.resolve(null);
		return new Promise((resolve) => {
			const done = new AbortController();
			const finish = (snapshot: ScmRootSnapshot | null): void => {
				if (done.signal.aborted) return;
				done.abort();
				resolve(snapshot);
			};
			signal.addEventListener('abort', () => finish(null), { once: true, signal: done.signal });
			const unsubscribe = this.#session.subscribe((event) => {
				if (event.kind === 'snapshot') finish({ root: event.root, rules: event.rules });
			});
			// A snapshot delivered during the subscription finished before it could end.
			if (done.signal.aborted) unsubscribe();
			else done.signal.addEventListener('abort', unsubscribe, { once: true });
		});
	}
}
