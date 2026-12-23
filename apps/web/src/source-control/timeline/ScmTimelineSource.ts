import { gitGraphMessages, sourceControlMessages, type IntlShape } from '@orchbee/i18n';
import { createElement, type ReactNode } from 'react';

import { FILE_OVERLAY_ACTION_IDS } from '../../file-overlay';
import {
	filePathKey,
	filePathName,
	readFilePathRules,
	type FilePathRules,
	type FileResource,
	type FileWorkspaceSession,
	type GitLogCommit,
	type GitRepositorySummary,
} from '../../file-session';
import {
	GIT_HISTORY_SOURCE_ID,
	type TimelineChange,
	type TimelineCommand,
	type TimelineInlineCommand,
	type TimelineItem,
	type TimelineLoad,
	type TimelineOpenInput,
	type TimelinePage,
	type TimelineRunCommand,
	type TimelineSource,
	type TimelineTarget,
} from '../../file-timeline';
import { GIT_GRAPH_ACTION_IDS, type OpenGitGraphInput } from '../../git-graph-actions';
import type {
	ScmCommitAuthorInput,
	ScmCommitHashInput,
	ScmCommitMessageInput,
	ScmCommitPageInput,
} from '../actions/registerScmCommitActions';
import { SCM_COMMIT_ACTION_IDS } from '../actions/scm-commit-action-ids';
import {
	ScmCommitDetails,
	type ScmCommitDetailsCommand,
} from '../components/scm-commit-details/ScmCommitDetails';
import { SCM_STATUS_MESSAGES } from '../constants/scm-status-messages';
import { scmChangeSides } from '../model/scm-change-sides';
import type { ScmResource } from '../model/scm-resource';
import { scmRepositoryOf } from '../model/scmRepositoryOf';
import type { ScmRepositoryState, ScmWorkspace } from '../model/ScmWorkspace';
import { scmWorkspaceOf } from '../model/scmWorkspaceOf';
import { scmGitHubRepositoryUrl } from '../utils/scmGitHubRepositoryUrl';
import { readScmLog, SCM_LOG_END, SCM_LOG_START, type ScmLogPosition } from './scm-log';
import { SCM_TIMELINE_ACTION_IDS } from './scm-timeline-action-ids';
import { changedScmTimelines, scmTimelineMarks } from './scm-timeline-changes';
import {
	scmEmptyTree,
	scmShortHash,
	scmTimelineCompareTitle,
	scmTimelineSide,
	type ScmTimelineVersion,
} from './scm-timeline-version';

/** VS Code's debounce of what changed in its repositories, in milliseconds. */
const CHANGE_DELAY_MS = 500;
/** How much of a commit's hash its details show. */
const DETAILS_HASH_LENGTH = 7;

type OpenItem = TimelineItem['open'];

interface ScmTimelineSourceOptions {
	readonly intl: IntlShape;
	/** Whether pages open in the person's browser, which Open on GitHub needs. */
	readonly opensPages: boolean;
	/** The versions chosen with Select for Compare, by the session they are of. */
	readonly selections: WeakMap<FileWorkspaceSession, ScmTimelineVersion>;
	readonly session: FileWorkspaceSession;
}

/** What the commits of one page have in common. */
interface CommitContext {
	/** The file they are the timeline of; null for a folder's or the Workspace's commits. */
	readonly file: FileResource | null;
	/** The repository's page on GitHub, which a path's commits open; null without one. */
	readonly gitHub: string | null;
	/** Whether their descriptions name the repository. */
	readonly named: boolean;
	readonly repository: string;
	readonly rules: FilePathRules;
}

/** A repository's part of the Workspace's timeline. */
interface RepositoryLog {
	readonly context: CommitContext;
	readonly position: ScmLogPosition;
}

/** A commit message's first line. */
function subjectOf(message: string): string {
	return message.split('\n', 1)[0] ?? '';
}

/**
 * The timeline of Git's commits: those that changed a file, following its renames, those below a
 * folder, or all of the Workspace's repositories by time; a file's staged changes come before them.
 */
export class ScmTimelineSource implements TimelineSource {
	readonly id = GIT_HISTORY_SOURCE_ID;
	readonly title = sourceControlMessages.timelineSource;
	readonly workspace = true;
	#available = false;
	/** Each repository's page on GitHub, with the upstream it had as its remotes were read. */
	readonly #gitHub = new Map<
		string,
		{ readonly upstream: string | null; readonly url: string | null }
	>();
	readonly #options: ScmTimelineSourceOptions;
	/** When something last happened in a repository since its timeline first showed. */
	readonly #times = new Map<string, number>();
	readonly #workspace: ScmWorkspace;

	constructor(options: ScmTimelineSourceOptions) {
		this.#options = options;
		this.#workspace = scmWorkspaceOf(options.session.git);
	}

	/** Once the Workspace has shown a repository, as VS Code's Git never takes its provider back. */
	readonly available = (): boolean => {
		this.#available ||= this.#workspace.state.repositories.length > 0;
		return this.#available;
	};

	readonly load = (target: TimelineTarget): TimelineLoad | null => {
		switch (target.kind) {
			case 'file':
				return (limit, signal) => this.#loadPath(target.resource, target.directory, limit, signal);
			case 'unsaved':
				return null;
			case 'workspace':
				return (limit, signal) => this.#loadWorkspace(limit, signal);
		}
	};

	readonly subscribe = (listener: (change: TimelineChange) => void): (() => void) => {
		let marks = scmTimelineMarks(this.#workspace.state);
		let timer: ReturnType<typeof setTimeout> | null = null;
		const unobserve = this.#workspace.observe(
			() => {
				const now = scmTimelineMarks(this.#workspace.state);
				const changed = changedScmTimelines(marks, now);
				marks = now;
				if (changed.length === 0) return;
				for (const repository of changed) this.#times.set(repository, Date.now());
				if (!this.#available && this.available()) listener({ kind: 'availability' });
				if (timer !== null) clearTimeout(timer);
				timer = setTimeout(() => {
					timer = null;
					listener({ kind: 'items', resource: null });
				}, CHANGE_DELAY_MS);
			},
			{ status: true },
		);
		return () => {
			unobserve();
			if (timer !== null) clearTimeout(timer);
		};
	};

	async #loadPath(
		resource: FileResource,
		directory: boolean,
		limit: number,
		signal: AbortSignal,
	): Promise<TimelinePage> {
		const rules = await readFilePathRules(this.#options.session, signal);
		const repository =
			rules === null ? null : scmRepositoryOf(this.#workspace.state, resource.path, rules);
		if (rules === null || repository === null) return { items: [], next: null };
		const context: CommitContext = {
			file: directory ? null : resource,
			gitHub: await this.#gitHubUrl(repository.summary, signal),
			named: false,
			repository: repository.summary.repository,
			rules,
		};
		const page = await this.#pathPage(
			context,
			resource.path,
			repository.summary.head.unborn ? SCM_LOG_END : SCM_LOG_START,
			limit,
			signal,
		);
		const staged = directory ? null : this.#staged(repository, resource, rules);
		return staged === null ? page : { ...page, items: [staged, ...page.items] };
	}

	async #pathPage(
		context: CommitContext,
		path: string,
		from: ScmLogPosition,
		limit: number,
		signal: AbortSignal,
	): Promise<TimelinePage> {
		const { file, repository } = context;
		const query = { follow: file !== null, path, repository };
		// The one commit more says whether others follow, and what the last one changed.
		const read = await readScmLog(this.#options.session.git, query, from, limit + 1, signal);
		const rest = { ...read, ahead: read.ahead.slice(limit) };
		return {
			items: read.ahead
				.slice(0, limit)
				.map((commit, index) => this.#commit(context, commit, read.ahead[index + 1] ?? null)),
			next:
				rest.ahead.length === 0
					? null
					: (more, moreSignal) => this.#pathPage(context, path, rest, more, moreSignal),
		};
	}

	async #loadWorkspace(limit: number, signal: AbortSignal): Promise<TimelinePage> {
		const rules = await readFilePathRules(this.#options.session, signal);
		if (rules === null) return { items: [], next: null };
		const { repositories } = this.#workspace.state;
		const named = repositories.length > 1;
		const logs = repositories.map(({ summary: { head, repository } }) => ({
			context: { file: null, gitHub: null, named, repository, rules },
			position: head.unborn ? SCM_LOG_END : SCM_LOG_START,
		}));
		return this.#workspacePage(logs, limit, signal);
	}

	async #workspacePage(
		logs: readonly RepositoryLog[],
		limit: number,
		signal: AbortSignal,
	): Promise<TimelinePage> {
		const { git } = this.#options.session;
		const read = await Promise.all(
			logs.map(async ({ context, position }): Promise<RepositoryLog> => {
				const { repository } = context;
				const query = { follow: false, path: repository, repository };
				try {
					return { context, position: await readScmLog(git, query, position, limit + 1, signal) };
				} catch {
					// The other repositories' commits show without those Git cannot read.
					return { context, position: SCM_LOG_END };
				}
			}),
		);
		signal.throwIfAborted();
		const taken = read.map(() => 0);
		const items = new Map<string, TimelineItem>();
		for (let count = 0; count < limit; count += 1) {
			let newest: { readonly commit: GitLogCommit; readonly log: number } | null = null;
			for (const [log, { position }] of read.entries()) {
				const commit = position.ahead[taken[log] ?? 0];
				if (
					commit !== undefined &&
					(newest === null || commit.commitTimeMs > newest.commit.commitTimeMs)
				) {
					newest = { commit, log };
				}
			}
			const context = newest === null ? undefined : read[newest.log]?.context;
			if (newest === null || context === undefined) break;
			taken[newest.log] = (taken[newest.log] ?? 0) + 1;
			const { commit } = newest;
			// Repositories may share commits, as the worktrees of one do.
			if (!items.has(commit.commit)) items.set(commit.commit, this.#commit(context, commit, null));
		}
		const rest = read.flatMap(({ context, position }, log) => {
			const ahead = position.ahead.slice(taken[log] ?? 0);
			return ahead.length === 0 ? [] : [{ context, position: { ...position, ahead } }];
		});
		return {
			items: [...items.values()],
			next:
				rest.length === 0
					? null
					: (more, moreSignal) => this.#workspacePage(rest, more, moreSignal),
		};
	}

	/** A repository's page on GitHub, read again as its upstream changes. */
	async #gitHubUrl(
		{ repository, upstream }: GitRepositorySummary,
		signal: AbortSignal,
	): Promise<string | null> {
		const { opensPages, session } = this.#options;
		if (!opensPages) return null;
		const name = upstream?.name ?? null;
		const known = this.#gitHub.get(repository);
		if (known !== undefined && known.upstream === name) return known.url;
		const refs = await session.git.refs({ repository }, signal);
		if (refs.kind === 'error') return null;
		const url = scmGitHubRepositoryUrl(refs.value.remotes);
		this.#gitHub.set(repository, { upstream: name, url });
		return url;
	}

	/** The file's staged changes, which VS Code dates by what last happened in the repository. */
	#staged(
		{ groups, summary: { repository } }: ScmRepositoryState,
		{ key }: FileResource,
		rules: FilePathRules,
	): TimelineItem | null {
		const resource = groups?.index.find(({ path }) => filePathKey(path, rules) === key);
		if (resource === undefined) return null;
		const { intl } = this.#options;
		const timestamp = this.#times.get(repository) ?? Date.now();
		this.#times.set(repository, timestamp);
		const { path } = resource;
		const name = filePathName(path, rules);
		const version: ScmTimelineVersion = { key, name, path, pathKey: key, ref: 'index', repository };
		const open = this.#stagedOpening(resource, version, rules);
		return {
			description: null,
			icon: 'git-commit',
			id: 'index',
			inline: () => [],
			label: intl.formatMessage(sourceControlMessages.groupIndex),
			menu: (selection) =>
				selection === null ? [[this.#openChanges(open)], this.#compareCommands(version)] : [],
			open,
			rename: null,
			side: scmTimelineSide(version),
			timestamp,
			tooltip: () =>
				createElement(ScmCommitDetails, {
					author: intl.formatMessage(sourceControlMessages.timelineYou),
					commands: [],
					message: intl.formatMessage(SCM_STATUS_MESSAGES[resource.status]),
					onMail: null,
					statistics: null,
					timestamp,
				}),
		};
	}

	/** Opens the diff of the last commit's version and the staged one. */
	#stagedOpening(
		resource: ScmResource,
		{ key, name, path, repository }: ScmTimelineVersion,
		rules: FilePathRules,
	): OpenItem {
		const { intl, session } = this.#options;
		const { modified, original } = scmChangeSides(resource, repository, rules);
		const empty = { kind: 'empty', resource: { key, path } } as const;
		return ({ focus, preview }) => ({
			change: {
				kind: 'change',
				left: original ?? empty,
				right: modified ?? empty,
				title: intl.formatMessage(sourceControlMessages.changeTitle, { name, version: 'index' }),
			},
			focus,
			preview,
			terminal: session.terminal,
			workspaceId: session.workspaceId,
		});
	}

	/** A commit; of a file's timeline, with the commit of the file before it. */
	#commit(
		context: CommitContext,
		commit: GitLogCommit,
		previous: GitLogCommit | null,
	): TimelineItem {
		const { intl } = this.#options;
		const { file, named, repository, rules } = context;
		const version = file === null ? null : this.#version(context, file, commit);
		const openCommit = this.#commitOpening(context, commit);
		const open = version === null ? openCommit : this.#comparison(context, version, previous);
		return {
			description: named
				? intl.formatMessage(sourceControlMessages.timelineDescription, {
						author: commit.authorName,
						repository: filePathName(repository, rules),
					})
				: commit.authorName,
			icon: 'git-commit',
			id: commit.commit,
			inline: () => [this.#inlineOpenCommit(openCommit)],
			label: subjectOf(commit.message),
			menu: (selection) =>
				selection === null
					? [
							[
								...(version === null ? [] : [this.#openChanges(open)]),
								this.#openCommit(openCommit),
								this.#showInGitGraph(context, commit),
								...this.#openOnGitHub(context, commit),
							],
							version === null ? [] : this.#compareCommands(version),
							[this.#copyHash(commit), this.#copyMessage(commit)],
						]
					: [],
			// A folder's or the Workspace's commit opens as its Open Commit does, however it is clicked.
			open: version === null ? () => openCommit({ focus: false, preview: true }) : open,
			rename: null,
			// Without the file's path in the commit there is no version to compare.
			side: version === null || commit.path === null ? null : scmTimelineSide(version),
			timestamp: commit.commitTimeMs,
			tooltip: (run) => this.#details(context, commit, openCommit, run),
		};
	}

	#version(
		{ repository, rules }: CommitContext,
		{ key, path }: FileResource,
		commit: GitLogCommit,
	): ScmTimelineVersion {
		const then = commit.path ?? path;
		return {
			key,
			name: filePathName(path, rules),
			path: then,
			pathKey: filePathKey(then, rules),
			ref: commit.commit,
			repository,
		};
	}

	/** Opens the diff of the file before a commit and in it. */
	#comparison(
		{ rules }: CommitContext,
		version: ScmTimelineVersion,
		previous: GitLogCommit | null,
	): OpenItem {
		const { intl, session } = this.#options;
		const path = previous?.path ?? version.path;
		const resource = { key: filePathKey(path, rules), path };
		const { name, ref, repository } = version;
		return ({ focus, preview }) => ({
			change: {
				kind: 'change',
				left:
					previous === null
						? { kind: 'empty', resource }
						: { kind: 'git', ref: previous.commit, repository, resource },
				right: scmTimelineSide(version),
				title: intl.formatMessage(sourceControlMessages.timelineDiffTitle, {
					left: scmShortHash(previous?.commit ?? scmEmptyTree(ref)),
					name,
					right: scmShortHash(ref),
				}),
			},
			focus,
			preview,
			terminal: session.terminal,
			workspaceId: session.workspaceId,
		});
	}

	/** Opens a list of everything a commit changed, scrolled to the timeline's file. */
	#commitOpening(
		{ file, repository }: CommitContext,
		{ commit, message, parents, path }: GitLogCommit,
	): OpenItem {
		const { intl, session } = this.#options;
		return ({ focus, preview }) => ({
			change: {
				commit,
				kind: 'commit-diff',
				parent: parents[0] ?? null,
				repository,
				reveal: file === null ? null : (path ?? file.path),
				title: intl.formatMessage(sourceControlMessages.timelineCommitTitle, {
					ref: scmShortHash(commit),
					subject: subjectOf(message),
				}),
			},
			focus,
			preview,
			terminal: session.terminal,
			workspaceId: session.workspaceId,
		});
	}

	/** Open Changes, which leaves the keys in the list. */
	#openChanges(open: OpenItem): TimelineCommand {
		return {
			actionId: FILE_OVERLAY_ACTION_IDS.openFile,
			input: open({ focus: false, preview: true }),
			label: this.#options.intl.formatMessage(sourceControlMessages.timelineOpenChanges),
		};
	}

	/** Open Commit, which leaves the keys in the list. */
	#openCommit(open: OpenItem): TimelineCommand {
		return {
			actionId: FILE_OVERLAY_ACTION_IDS.openFile,
			input: open({ focus: false, preview: true }),
			label: this.#options.intl.formatMessage(sourceControlMessages.timelineOpenCommit),
		};
	}

	#inlineOpenCommit(open: OpenItem): TimelineInlineCommand {
		return { ...this.#openCommit(open), icon: 'diff-multiple' };
	}

	/** Compare with Selected, once a version of the file is, and Select for Compare. */
	#compareCommands(version: ScmTimelineVersion): readonly TimelineCommand[] {
		const { intl, selections, session } = this.#options;
		const selected = selections.get(session);
		const select: TimelineCommand = {
			actionId: SCM_TIMELINE_ACTION_IDS.selectForCompare,
			input: version,
			label: intl.formatMessage(sourceControlMessages.timelineSelectForCompare),
		};
		if (selected === undefined || selected.key !== version.key) return [select];
		const input: TimelineOpenInput = {
			change: {
				kind: 'change',
				left: scmTimelineSide(selected),
				right: scmTimelineSide(version),
				title: scmTimelineCompareTitle(intl, selected, version),
			},
			focus: true,
			preview: true,
			terminal: session.terminal,
			workspaceId: session.workspaceId,
		};
		return [
			{
				actionId: FILE_OVERLAY_ACTION_IDS.openFile,
				input,
				label: intl.formatMessage(sourceControlMessages.timelineCompareWithSelected),
			},
			select,
		];
	}

	/** Show in Git Graph, which a window without graphs does not offer. */
	#showInGitGraph({ repository }: CommitContext, { commit }: GitLogCommit): TimelineCommand {
		const { intl, session } = this.#options;
		const { terminal, workspaceId } = session;
		const input: OpenGitGraphInput = { commit, repository, terminal, workspaceId };
		return {
			actionId: GIT_GRAPH_ACTION_IDS.open,
			input,
			label: intl.formatMessage(gitGraphMessages.showIn),
		};
	}

	#openOnGitHub({ gitHub }: CommitContext, { commit }: GitLogCommit): readonly TimelineCommand[] {
		if (gitHub === null) return [];
		const input: ScmCommitPageInput = { commit, repositoryUrl: gitHub };
		return [
			{
				actionId: SCM_COMMIT_ACTION_IDS.openOnGitHub,
				input,
				label: this.#options.intl.formatMessage(sourceControlMessages.timelineOpenOnGitHub),
			},
		];
	}

	#copyHash({ commit }: GitLogCommit): TimelineCommand {
		const input: ScmCommitHashInput = { commit };
		return {
			actionId: SCM_COMMIT_ACTION_IDS.copyHash,
			input,
			label: this.#options.intl.formatMessage(sourceControlMessages.timelineCopyHash),
		};
	}

	#copyMessage({ message }: GitLogCommit): TimelineCommand {
		const input: ScmCommitMessageInput = { message };
		return {
			actionId: SCM_COMMIT_ACTION_IDS.copyMessage,
			input,
			label: this.#options.intl.formatMessage(sourceControlMessages.timelineCopyMessage),
		};
	}

	/** A commit's hover. */
	#details(
		context: CommitContext,
		commit: GitLogCommit,
		openCommit: OpenItem,
		run: TimelineRunCommand,
	): ReactNode {
		const { intl, opensPages } = this.#options;
		const { authorEmail, authorName, commitTimeMs, message, statistics } = commit;
		const mail: ScmCommitAuthorInput = { email: authorEmail };
		const offer = (
			command: TimelineCommand,
			face: Pick<ScmCommitDetailsCommand, 'icon' | 'text'>,
		): ScmCommitDetailsCommand => ({
			...face,
			label: command.label,
			onRun: () => run(command),
		});
		return createElement(ScmCommitDetails, {
			author: authorName,
			commands: [
				offer(this.#openCommit(openCommit), {
					icon: 'git-commit',
					text: commit.commit.slice(0, DETAILS_HASH_LENGTH),
				}),
				offer(this.#copyHash(commit), { icon: 'copy', text: null }),
				...this.#openOnGitHub(context, commit).map((command) =>
					offer(command, { icon: null, text: command.label }),
				),
			],
			message,
			onMail:
				opensPages && authorEmail !== ''
					? () =>
							run({
								actionId: SCM_COMMIT_ACTION_IDS.writeToAuthor,
								input: mail,
								label: intl.formatMessage(sourceControlMessages.timelineWriteToAuthor),
							})
					: null,
			statistics,
			timestamp: commitTimeMs,
		});
	}
}
