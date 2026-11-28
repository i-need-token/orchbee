import { resolveOrchbeeLocale, sourceControlMessages, type IntlShape } from '@orchbee/i18n';

import {
	filePathChild,
	type FilePathRules,
	type FileRoot,
	type FileWorkspaceSession,
	type GitSummary,
} from '../../file-session';
import { readSetting, type UserSettingsControl, type UserSettingsState } from '../../user-settings';
import { GIT_DOWNLOADS } from '../constants/git-downloads';
import type {
	SourceControlNotifications,
	SourceControlQuickInput,
} from '../types/source-control-ports';
import { gitFailureNotice } from '../utils/gitFailureNotice';
import { scmNameComparer } from '../utils/scmNameComparer';
import { scmRepositoryPickEntries } from './scmRepositoryPickEntries';

/** What the notices told in the window's run, which outlives each session they follow. */
interface ScmNoticeMemory {
	/** Each Workspace's repositories the run warned had too many changes. */
	readonly limits: Map<string, Set<string>>;
	/** Machines whose missing Git the run warned about. */
	readonly missingGit: Set<string>;
	/** Each Workspace's parent repositories the run asked about, or opened for Always. */
	readonly parents: Map<string, Set<string>>;
}

interface ScmDiscoveryNoticesOptions {
	/** The window's current locale, read each time a notice shows. */
	readonly intl: () => IntlShape;
	readonly memory: ScmNoticeMemory;
	readonly notifications: SourceControlNotifications;
	/** Opens a page in the person's browser; without it the missing-Git warning offers no download. */
	readonly openExternal: () => ((target: string) => void) | undefined;
	readonly quickInput: SourceControlQuickInput;
	readonly session: FileWorkspaceSession;
	/** The user's settings; without them each keeps its default, and an answer lasts for the run. */
	readonly settings: UserSettingsControl | undefined;
}

/** The root and the rules of the machine holding it. */
interface ScmRootSnapshot {
	readonly root: FileRoot;
	readonly rules: FilePathRules;
}

type ScmSettingsSnapshot = UserSettingsState['snapshot'];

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
 * repositories found above its root, that a repository has too many changes for a whole status,
 * and that the machine has no Git, which VS Code tells only when an open folder is a Git
 * repository. Each is told once in the window's run, and only once the settings file arrives, so
 * an answer it holds stands: Never and Always answer the question for good, Always also opening
 * every repository found later, and Don't Show Again ends its warning. Yes lists the repositories
 * to pick from, as Open Repositories In Parent Folders does. Leaving the Workspace withdraws what
 * was not answered, which its next session tells again.
 */
export class ScmDiscoveryNotices {
	/** A run's memory, which every session's notices in the window share. */
	static createMemory(): ScmNoticeMemory {
		return { limits: new Map(), missingGit: new Set(), parents: new Map() };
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
	#summary: GitSummary | null = null;
	readonly #unsubscribe: readonly (() => void)[];

	constructor({
		intl,
		memory,
		notifications,
		openExternal,
		quickInput,
		session,
		settings,
	}: ScmDiscoveryNoticesOptions) {
		this.#intl = intl;
		this.#memory = memory;
		this.#notifications = notifications;
		this.#openExternal = openExternal;
		this.#quickInput = quickInput;
		this.#session = session;
		this.#settings = settings;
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
		this.#reviewParents(summary, snapshot);
		this.#reviewLimits(summary, snapshot);
	}

	#reviewGit(summary: GitSummary, snapshot: ScmSettingsSnapshot): void {
		if (summary.git.state !== 'missing' || this.#gitReviewed) return;
		this.#gitReviewed = true;
		if (readSetting(snapshot, 'git.ignore_missing_git_warning')) return;
		if (!this.#memory.missingGit.has(this.#session.machine)) void this.#warnMissingGit();
	}

	async #warnMissingGit(): Promise<void> {
		const signal = this.#abort.signal;
		const { machine, tree } = this.#session;
		const place = await this.#rootSnapshot(signal);
		if (place?.root.state !== 'present') return;
		const gitPath = filePathChild(place.root.path, '.git', place.rules);
		const stat = await tree.stat([gitPath], signal);
		if (stat.kind !== 'ok' || stat.value[0]?.kind !== 'entry') return;
		if (signal.aborted || this.#memory.missingGit.has(machine)) return;
		this.#memory.missingGit.add(machine);
		const intl = this.#intl();
		const dontShowAgain = intl.formatMessage(sourceControlMessages.noticeDontShowAgain);
		const buttons =
			this.#openExternal() === undefined
				? [dontShowAgain]
				: [intl.formatMessage(sourceControlMessages.noticeDownloadGit), dontShowAgain];
		const outcome = await this.#notifications.notify({
			buttons,
			message: intl.formatMessage(sourceControlMessages.noticeMissingGit),
			severity: 'warning',
			signal,
		});
		if (signal.aborted) {
			this.#memory.missingGit.delete(machine);
			return;
		}
		if (outcome.kind !== 'chosen') return;
		if (outcome.index === buttons.length - 1) {
			void this.#settings?.set('git.ignore_missing_git_warning', true);
		} else {
			this.#openExternal()?.(GIT_DOWNLOADS[place.rules.os]);
		}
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
			await this.#pickParents(candidates);
			return;
		}
		const always = outcome.index === 1;
		void this.#settings?.set('git.open_repository_in_parent_folders', always ? 'always' : 'never');
		if (always) await this.#open(candidates);
	}

	async #pickParents(candidates: readonly string[]): Promise<void> {
		const signal = this.#abort.signal;
		const place = candidates.length === 0 ? null : await this.#rootSnapshot(signal);
		if (place === null) return;
		const intl = this.#intl();
		const outcome = await this.#quickInput.pick({
			entries: scmRepositoryPickEntries(candidates, {
				allLabel: intl.formatMessage(sourceControlMessages.repositoryPickerAll),
				compareNames: scmNameComparer(resolveOrchbeeLocale([intl.locale])),
				separator: place.rules.separator,
			}),
			placeholder: intl.formatMessage(sourceControlMessages.parentRepositoriesPlaceholder),
			signal,
			title: intl.formatMessage(sourceControlMessages.parentRepositoriesTitle),
		});
		if (outcome.kind === 'accepted') await this.#open(outcome.value);
	}

	/** Admits each repository's working tree, telling the first refusal as Git's failures are told. */
	async #open(repositories: readonly string[]): Promise<void> {
		const signal = this.#abort.signal;
		for (const repository of repositories) {
			const result = await this.#session.grants.consentRepository(repository, signal);
			if (result.kind === 'ok') continue;
			if (result.error.code !== 'cancelled') {
				void this.#notifications.notify(gitFailureNotice(this.#intl(), result.error));
			}
			return;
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
		const intl = this.#intl();
		const outcome = await this.#notifications.notify({
			buttons: [
				intl.formatMessage(sourceControlMessages.noticeOk),
				intl.formatMessage(sourceControlMessages.noticeDontShowAgain),
			],
			message: intl.formatMessage(sourceControlMessages.noticeTooManyChanges, {
				path: repository,
			}),
			severity: 'warning',
			signal,
		});
		if (signal.aborted) {
			remembered(this.#memory.limits, this.#session.workspaceId).delete(repository);
			return;
		}
		if (outcome.kind === 'chosen' && outcome.index === 1) {
			void this.#settings?.set('git.ignore_limit_warning', true);
		}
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
