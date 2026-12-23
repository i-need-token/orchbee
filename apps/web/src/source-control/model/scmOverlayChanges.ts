import type { ActionResult } from '@orchbee/actions';
import type { IntlShape } from '@orchbee/i18n';

import type {
	FileOverlayChange,
	FileOverlayChanges,
	FileOverlayFileChanges,
	FileOverlayFileGit,
	FileOverlayListChanges,
	FileOverlayPlace,
	FileOverlayQuickDiffVersions,
	FileOverlayStagedText,
	FileOverlayStashCommand,
	FileTabChange,
	FileTabStashDiff,
} from '../../file-overlay';
import {
	filePathChild,
	filePathKey,
	isFilePathWithin,
	type FilePathRules,
	type FileResource,
	type FileRoot,
	type FileWorkspaceSession,
	type GitCommitChange,
} from '../../file-session';
import type {
	SourceControlGitSessions,
	SourceControlNotifications,
	SourceControlQuestions,
} from '../types/source-control-ports';
import { gitRequestId } from '../utils/gitRequestId';
import { runWithSessionKept } from '../utils/runWithSessionKept';
import { scmChangeOpening, scmChangeSides } from './scm-change-sides';
import type { ScmCurrentChange } from './scm-discard';
import type { ScmGroupId, ScmResource } from './scm-resource';
import { scmGitRun } from './scm-git-run';
import { scmCommitChangeSides } from './scmCommitChangeSides';
import { ScmCommitChanges } from './ScmCommitChanges';
import { scmChangeStash } from './scmChangeStash';
import { scmRepositoryOf } from './scmRepositoryOf';
import { scmStaging } from './scmStaging';
import { scmWorkspaceOf } from './scmWorkspaceOf';
import type { ScmWorkspace, ScmWorkspaceState } from './ScmWorkspace';

/** The groups VS Code's Git looks through for a file's change, in its order. */
const FILE_GROUPS: readonly ScmGroupId[] = ['workingTree', 'index', 'merge'];

const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };

/** The untracked files of a stash that holds none. */
const NO_CHANGES: readonly FileOverlayChange[] = [];

/** What the overlay's Git commands keep, and where they tell and ask what VS Code's Git does. */
interface ScmOverlayPorts {
	readonly gitSessions: SourceControlGitSessions;
	readonly notifications: SourceControlNotifications;
	readonly questions: SourceControlQuestions;
	/** Finds the Git of a tab's own repository, which this session may not show. */
	readonly tabs: Pick<FileOverlayChanges, 'git' | 'list'>;
}

/** The innermost repository around a file. */
interface ScmRepositoryAround {
	readonly repository: string;
	/** Whether the session shows it, rather than waiting for the person's word to. */
	readonly shown: boolean;
}

/** One session's changes, for the files and the lists of the repositories it shows. */
interface ScmSessionChanges
	extends
		FileOverlayChanges,
		Omit<FileOverlayFileGit, 'reader'>,
		Omit<FileOverlayListChanges, 'reader'> {
	/** The repository around a file; null without one, and undefined until its Git has told. */
	around(file: FileResource): ScmRepositoryAround | null | undefined;
	/** Whether the session shows this repository; null until its Git has told which it does. */
	shows(repository: string): boolean | null;
}

interface ListedCommit {
	readonly changes: readonly GitCommitChange[];
	readonly rules: FilePathRules;
	readonly value: readonly FileOverlayChange[];
}

interface ListedGroup {
	readonly resources: readonly ScmResource[];
	readonly rules: FilePathRules;
	readonly value: readonly FileOverlayChange[];
}

interface ListedStash {
	readonly others: readonly FileOverlayChange[];
	readonly tracked: readonly FileOverlayChange[];
	readonly value: readonly FileOverlayChange[];
}

interface FileChanges {
	readonly byKey: Map<string, FileTabChange | null>;
	readonly rules: FilePathRules;
	readonly state: ScmWorkspaceState;
}

interface FileQuickDiffVersions {
	readonly key: string;
	readonly rules: FilePathRules;
	readonly state: ScmWorkspaceState;
	readonly value: FileOverlayQuickDiffVersions | null;
}

/** A file's first change in the groups, with the repository that lists it. */
function findChange(
	state: ScmWorkspaceState,
	key: string,
	rules: FilePathRules,
	among: readonly ScmGroupId[],
): ScmCurrentChange | null {
	for (const group of among) {
		for (const { groups, summary } of state.repositories) {
			const resource = groups?.[group].find(({ path }) => filePathKey(path, rules) === key);
			if (resource !== undefined) return { repository: summary.repository, resource };
		}
	}
	return null;
}

/** The versions VS Code's Git gives Quick Diff for a file, by where its repository lists it. */
function quickDiffVersions(
	state: ScmWorkspaceState,
	{ key, path }: FileResource,
	rules: FilePathRules,
): FileOverlayQuickDiffVersions | null {
	const listed = scmRepositoryOf(state, path, rules);
	if (listed === null || listed.groups === null) return null;
	const { index, merge, workingTree } = listed.groups;
	const { repository } = listed.summary;
	const isFile = (resource: ScmResource): boolean => filePathKey(resource.path, rules) === key;
	const untracked = workingTree.some((each) => each.status === 'untracked' && isFile(each));
	// What lies in the `.git` folder, such as a commit's message, has no version in the index.
	const internal = isFilePathWithin(path, filePathChild(repository, '.git', rules), rules);
	return {
		head: index.some(isFile),
		index: !internal && !untracked && !merge.some(isFile),
		repository,
	};
}

/**
 * The overlay's view of the session's one Source Control state. It reads the rows and follows the
 * Workspace's path rules while any tab follows it, and keeps each answer while the rows and rules it
 * came from stay the same, so a tab gets the same list until something in it changes.
 */
class ScmOverlayChanges implements ScmSessionChanges {
	readonly #commits: ScmCommitChanges;
	readonly #commitLists = new Map<string, ListedCommit>();
	#files: FileChanges | null = null;
	readonly #groups = new Map<string, ListedGroup>();
	readonly git: FileOverlayChanges['git'];
	readonly #git: ReturnType<typeof scmGitRun>;
	readonly #gitSessions: SourceControlGitSessions;
	readonly #intl: IntlShape;
	readonly list: FileOverlayChanges['list'];
	readonly #listeners = new Set<() => void>();
	#place: FileOverlayPlace | null = null;
	/** The last answer, which a file's tab asks for again each time it renders. */
	#quickDiff: FileQuickDiffVersions | null = null;
	readonly #questions: SourceControlQuestions;
	readonly #session: FileWorkspaceSession;
	readonly #stashes = new Map<string, ListedStash>();
	readonly #staging: ReturnType<typeof scmStaging>;
	#stop: (() => void) | null = null;
	readonly #workspace: ScmWorkspace;

	constructor(session: FileWorkspaceSession, intl: IntlShape, ports: ScmOverlayPorts) {
		this.git = ports.tabs.git;
		this.#git = scmGitRun({ ...ports, intl, session });
		this.#commits = new ScmCommitChanges({
			git: session.git,
			isReady: () => !this.#workspace.state.outdated,
			onFailed: (error) => {
				this.#git.settle(error);
			},
			onRead: () => this.#notify(),
		});
		this.#gitSessions = ports.gitSessions;
		this.#intl = intl;
		this.list = ports.tabs.list;
		this.#questions = ports.questions;
		this.#session = session;
		const separator = (): string => this.#rules?.separator ?? '/';
		this.#staging = scmStaging({ ...ports, intl, separator, session });
		this.#workspace = scmWorkspaceOf(session.git);
	}

	around({ path }: FileResource): ScmRepositoryAround | null | undefined {
		const rules = this.#rules;
		const { repositories, summary } = this.#workspace.state;
		if (rules === null || summary === null) return undefined;
		const holding = [
			...repositories.map((each) => ({ repository: each.summary.repository, shown: true })),
			...summary.candidates.map((repository) => ({ repository, shown: false })),
		].filter(({ repository }) => isFilePathWithin(path, repository, rules));
		// Each lies in the next, so the innermost has the longest path.
		return holding.reduce<ScmRepositoryAround | null>(
			(inner, each) =>
				inner !== null && inner.repository.length >= each.repository.length ? inner : each,
			null,
		);
	}

	change(resource: FileResource): FileTabChange | null {
		const rules = this.#rules;
		if (rules === null) return null;
		const { state } = this.#workspace;
		if (this.#files?.state !== state || this.#files.rules !== rules) {
			this.#files = { byKey: new Map(), rules, state };
		}
		const { byKey } = this.#files;
		const known = byKey.get(resource.key);
		if (known !== undefined) return known;
		const found = findChange(state, resource.key, rules, FILE_GROUPS);
		const opening =
			found === null ? null : scmChangeOpening(found.resource, found.repository, rules, this.#intl);
		const change = opening !== null && 'change' in opening ? opening.change : null;
		byKey.set(resource.key, change);
		return change;
	}

	commit(
		repository: string,
		commit: string,
		parent: string | null,
	): readonly FileOverlayChange[] | null {
		const rules = this.#rules;
		// Git is asked once it has found the repository, as a tab from an earlier run waits for it.
		if (rules === null || this.shows(repository) !== true) return null;
		const changes = this.#commits.list(repository, commit, parent);
		if (changes === null) return null;
		const id = `${parent ?? ''}\0${commit}\0${repository}`;
		const known = this.#commitLists.get(id);
		if (known?.changes === changes && known.rules === rules) return known.value;
		const { separator } = rules;
		const value = changes.map((change): FileOverlayChange => {
			const { path } = change;
			return {
				...scmCommitChangeSides(change, { commit, parent, repository }, rules),
				name: path.slice(path.lastIndexOf(separator) + 1),
				resource: { key: filePathKey(path, rules), path },
			};
		});
		this.#commitLists.set(id, { changes, rules, value });
		return value;
	}

	file(resource: FileResource): FileOverlayFileChanges | null {
		const rules = this.#rules;
		if (rules === null) return null;
		const groups = scmRepositoryOf(this.#workspace.state, resource.path, rules)?.groups;
		if (groups === undefined || groups === null) return null;
		const lists = (group: ScmGroupId): boolean =>
			groups[group].some(({ path }) => filePathKey(path, rules) === resource.key);
		return { merge: lists('merge'), staged: lists('index'), unstaged: lists('workingTree') };
	}

	group(repository: string, group: ScmGroupId): readonly FileOverlayChange[] | null {
		const rules = this.#rules;
		const { repositories } = this.#workspace.state;
		const listed = repositories.find((each) => each.summary.repository === repository);
		// Null until the repository's rows are first read.
		const resources = listed?.groups?.[group];
		if (rules === null || resources === undefined) return null;
		const id = `${group}\0${repository}`;
		const known = this.#groups.get(id);
		if (known?.resources === resources && known.rules === rules) return known.value;
		const { separator } = rules;
		const value = resources.flatMap((resource): FileOverlayChange[] => {
			const { path } = resource;
			const { modified, original } = scmChangeSides(resource, repository, rules);
			// A change with neither side, as one both branches deleted, has nothing to compare.
			if (modified === null && original === null) return [];
			return [
				{
					modified,
					name: path.slice(path.lastIndexOf(separator) + 1),
					original,
					resource: { key: filePathKey(path, rules), path },
				},
			];
		});
		this.#groups.set(id, { resources, rules, value });
		return value;
	}

	changeStash(
		command: FileOverlayStashCommand,
		stash: FileTabStashDiff,
		context: Parameters<FileOverlayListChanges['changeStash']>[2],
		close: () => void,
	): Promise<ActionResult<void>> {
		const options = {
			git: this.#git,
			intl: this.#intl,
			questions: this.#questions,
			session: this.#session,
		};
		return this.#kept(() => scmChangeStash(options, command, stash, context, close));
	}

	async isLink({ path }: FileResource, signal: AbortSignal): Promise<boolean> {
		const stated = await this.#session.tree.stat([path], signal);
		const [item] = stated.kind === 'ok' ? stated.value : [];
		return item?.kind === 'entry' && item.entry.symlink;
	}

	place(): FileOverlayPlace | null {
		return this.#place;
	}

	quickDiff(resource: FileResource): FileOverlayQuickDiffVersions | null {
		const rules = this.#rules;
		if (rules === null) return null;
		const { key } = resource;
		const { state } = this.#workspace;
		const known = this.#quickDiff;
		if (known?.key === key && known.rules === rules && known.state === state) return known.value;
		const value = quickDiffVersions(state, resource, rules);
		this.#quickDiff = { key, rules, state, value };
		return value;
	}

	shows(repository: string): boolean | null {
		const { repositories, summary } = this.#workspace.state;
		if (summary === null) return null;
		return repositories.some((each) => each.summary.repository === repository);
	}

	async stage(
		{ key }: FileResource,
		context: Parameters<FileOverlayFileGit['stage']>[1],
	): Promise<ActionResult<void>> {
		const change = this.#find(key, FILE_GROUPS);
		if (change === null) return UNCHANGED;
		return this.#kept(() => this.#staging.stage([change], 'conflicts-first', context));
	}

	async stageText(
		{ path }: FileResource,
		{ bom, encoding, text }: FileOverlayStagedText,
		signal: AbortSignal,
	): Promise<ActionResult<void>> {
		const rules = this.#rules;
		const listed = rules === null ? null : scmRepositoryOf(this.#workspace.state, path, rules);
		if (listed === null) return UNCHANGED;
		const { repository } = listed.summary;
		const mutation = { bom, encoding, op: 'stage-content', path, repository, text } as const;
		return this.#kept(async () => {
			const result = await this.#session.git.run(gitRequestId(), mutation, signal);
			return this.#git.settle(result.kind === 'error' ? result.error : null);
		});
	}

	stash({
		commit,
		parent,
		repository,
		untracked,
	}: FileTabStashDiff): readonly FileOverlayChange[] | null {
		const tracked = this.commit(repository, commit, parent);
		const others = untracked === null ? NO_CHANGES : this.commit(repository, untracked, null);
		if (tracked === null || others === null) return null;
		if (others.length === 0) return tracked;
		const id = `${commit}\0${repository}`;
		const known = this.#stashes.get(id);
		if (known?.others === others && known.tracked === tracked) return known.value;
		const value = [...tracked, ...others];
		this.#stashes.set(id, { others, tracked, value });
		return value;
	}

	async unstage({ key }: FileResource, signal: AbortSignal): Promise<ActionResult<void>> {
		const change = this.#find(key, ['index']);
		if (change === null) return UNCHANGED;
		return this.#kept(async () =>
			this.#git.settle(await this.#git.paths('unstage', [change], signal)),
		);
	}

	#kept(run: () => Promise<ActionResult<void>>): Promise<ActionResult<void>> {
		return runWithSessionKept(this.#gitSessions, this.#session, run);
	}

	#find(key: string, among: readonly ScmGroupId[]): ScmCurrentChange | null {
		const rules = this.#rules;
		return rules === null ? null : findChange(this.#workspace.state, key, rules, among);
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		if (this.#stop === null) {
			const unobserve = this.#workspace.observe(() => this.#notify(), { status: true });
			const unfollow = this.#session.subscribe((event) => {
				if (event.kind === 'gap') return;
				const { root } = event;
				const rules = event.kind === 'snapshot' ? event.rules : this.#rules;
				if (root !== null && rules !== null) this.#follow(root, rules);
			});
			this.#stop = () => {
				unobserve();
				unfollow();
				this.#commits.clear();
				this.#commitLists.clear();
				this.#stashes.clear();
			};
		}
		return () => {
			if (!this.#listeners.delete(listener) || this.#listeners.size > 0) return;
			this.#stop?.();
			this.#stop = null;
		};
	};

	get #rules(): FilePathRules | null {
		return this.#place?.rules ?? null;
	}

	#follow(root: FileRoot, rules: FilePathRules): void {
		const path = root.state === 'none' ? null : root.path;
		if (this.#place?.rules === rules && this.#place.root === path) return;
		this.#place = { root: path, rules };
		this.#notify();
	}

	#notify(): void {
		for (const each of this.#listeners) each();
	}
}

/**
 * Source Control's changes in a session for the overlay's tabs, titled and ordered for `intl`'s
 * locale, telling a failed change through `ports`. Each call answers from the session's one Source
 * Control state.
 */
export function scmOverlayChanges(
	session: FileWorkspaceSession,
	intl: IntlShape,
	ports: ScmOverlayPorts,
): ScmSessionChanges {
	return new ScmOverlayChanges(session, intl, ports);
}
