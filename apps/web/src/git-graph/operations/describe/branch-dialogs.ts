import { gitGraphOperationsMessages } from '@orchbee/i18n';

import { NO_ROW } from '../../graph/graph-rows';
import type { GraphReference } from '../../model/graphReferences';
import type { ReadHistory } from '../../model/shown-history';
import { commitsLeftBehind, commitsOnlyOn, type BranchCommits } from '../facts/commits-left-behind';
import { commonAncestor } from '../facts/commonAncestor';
import { deletionNeedsForce } from '../facts/deletionNeedsForce';
import {
	referencePoint,
	revisionOf,
	upstreamOf,
	type GraphPoint,
	type NamedPoint,
} from '../facts/graph-points';
import { latestOf, mainLines } from '../facts/main-lines';
import { movableBranches } from '../facts/movableBranches';
import type { GraphDialogBlock, GraphDialogContent } from '../types/graph-dialog';
import { shortCommit } from '../utils/shortCommit';
import { contentOn } from './contentOn';
import { gitCommand, gitCommands } from './git-command-line';
import {
	checkedName,
	commitsBlock,
	hasTrackedChanges,
	keptWords,
	filesBlock,
	type GraphDialogView,
} from './graph-dialog-parts';

const messages = gitGraphOperationsMessages;

type Change<Choices> = (changed: Partial<Choices>) => void;

/** What Git is asked to act on, as a person would type it. */
export function typedRevision(history: ReadHistory, point: GraphPoint): string {
	return point.reference === null ? shortCommit(point.commit) : revisionOf(history, point);
}

export interface LookChoices {
	/** Whether a branch starts there. */
	readonly branch: boolean;
	readonly name: string;
}

/** Switching to a commit that no branch follows from there. */
export function describeLook(
	view: GraphDialogView,
	point: GraphPoint,
	{ branch, name }: LookChoices,
	change: Change<LookChoices>,
): GraphDialogContent {
	const { history, words } = view;
	const checked = checkedName(view, 'branch', name);
	const revision = typedRevision(history, point);
	return {
		blocks: [
			{
				id: 'how',
				kind: 'ways',
				label: words.say(messages.dialogHow),
				options: [
					{
						choose: () => change({ branch: false }),
						chosen: !branch,
						detail: words.say(messages.lookOnlyDetail),
						id: 'only',
						label: words.say(messages.lookOnly),
						term: words.say(messages.wordDetached),
					},
					{
						choose: () => change({ branch: true }),
						chosen: branch,
						detail: words.say(messages.lookBranchDetail),
						id: 'branch',
						label: words.say(messages.lookBranch),
					},
				],
			},
			...(branch
				? [
						{
							...checked.block,
							id: 'name',
							kind: 'text' as const,
							label: words.say(messages.dialogName),
							onChange: (value: string) => change({ name: value }),
							value: name,
						},
					]
				: []),
		],
		command: branch
			? gitCommand('checkout', '-b', checked.typed, revision)
			: gitCommand('checkout', '--detach', revision),
		primary: { label: words.say(branch ? messages.lookBranchSubmit : messages.lookSubmit) },
		summary: null,
		title: words.say(messages.lookTitle, { name: words.point(point) }),
	};
}

export interface NewBranchChoices {
	readonly checkout: boolean;
	readonly name: string;
}

/** A new branch at a commit; a name that is taken offers the branch that has it. */
export function describeNewBranch(
	view: GraphDialogView,
	from: GraphPoint,
	{ checkout, name }: NewBranchChoices,
	change: Change<NewBranchChoices>,
	summary: string | null = null,
): GraphDialogContent<'open'> {
	const { history, words } = view;
	const { block, existing, typed } = checkedName(view, 'branch', name);
	const start = typedRevision(history, from);
	const untracked = from.reference?.kind === 'remote-branch' ? '--no-track' : null;
	const open = existing !== null && existing !== history.references.current ? existing : null;
	return {
		blocks: [
			{
				...block,
				asks: true,
				id: 'name',
				kind: 'text',
				label: words.say(messages.dialogName),
				onChange: (value) => change({ name: value }),
				value: name,
			},
			{
				checked: checkout,
				hint:
					checkout && hasTrackedChanges(view.summary)
						? words.say(messages.branchCarries)
						: undefined,
				id: 'checkout',
				kind: 'check',
				label: words.say(messages.branchSwitch),
				onChange: (checked) => change({ checkout: checked }),
			},
		],
		command: checkout
			? gitCommand('checkout', '-b', typed, untracked, start)
			: gitCommand('branch', untracked, typed, start),
		others:
			open === null
				? []
				: [{ id: 'open', label: words.say(messages.menuSwitch, { name: open.short }) }],
		primary: { label: words.say(messages.branchSubmit) },
		summary,
		title: words.say(messages.branchTitle, { name: words.point(from) }),
	};
}

/** A branch at the commit a stash was made on, with its changes. */
export function describeStashBranch(
	view: GraphDialogView,
	stash: { readonly index: number; readonly message: string },
	{ name }: { readonly name: string },
	change: Change<{ readonly name: string }>,
): GraphDialogContent {
	const { words } = view;
	const { block, typed } = checkedName(view, 'branch', name);
	return {
		blocks: [
			{
				...block,
				asks: true,
				id: 'name',
				kind: 'text',
				label: words.say(messages.dialogName),
				onChange: (value) => change({ name: value }),
				value: name,
			},
		],
		command: gitCommand('stash', 'branch', typed, `stash@{${stash.index}}`),
		primary: { label: words.say(messages.branchSubmit) },
		summary: words.say(messages.stashBranchSummary),
		title: words.say(messages.branchTitle, {
			name: words.say(messages.commitName, { subject: stash.message }),
		}),
	};
}

export function describeRename(
	view: GraphDialogView,
	branch: GraphReference,
	{ name }: { readonly name: string },
	change: Change<{ readonly name: string }>,
): GraphDialogContent {
	const { history, words } = view;
	const { block, typed } = checkedName(view, 'branch', name, branch.short);
	const upstream = upstreamOf(history, branch);
	return {
		blocks: [
			{
				...block,
				asks: true,
				id: 'name',
				kind: 'text',
				label: words.say(messages.dialogName),
				onChange: (value) => change({ name: value }),
				value: name,
			},
		],
		command: gitCommand('branch', '-m', branch.short, typed),
		primary: { label: words.say(messages.renameSubmit) },
		summary:
			upstream === null ? null : words.say(messages.renameKeeps, { upstream: upstream.short }),
		title: words.say(messages.renameTitle, { branch: branch.short }),
	};
}

export interface UpstreamChoices {
	/** The full name of the remote branch; empty for none. */
	readonly upstream: string;
}

/** Which remote branch a branch follows; those of its own name come first. */
export function describeUpstream(
	{ history, words }: GraphDialogView,
	branch: GraphReference,
	{ upstream }: UpstreamChoices,
	change: Change<UpstreamChoices>,
): GraphDialogContent {
	const { all, byName } = history.references;
	const remotes = all.filter(({ kind }) => kind === 'remote-branch');
	const alike = remotes.filter(({ local }) => local === branch.local);
	const chosen = byName.get(upstream);
	const isSame = upstream === (branch.upstream ?? '');
	let command: string | null = null;
	if (chosen !== undefined) {
		command = gitCommand('branch', `--set-upstream-to=${chosen.short}`, branch.short);
	} else if (!isSame) command = gitCommand('branch', '--unset-upstream', branch.short);
	return {
		blocks: [
			{
				id: 'upstream',
				kind: 'choice',
				label: words.say(messages.upstreamField),
				onChange: (value) => change({ upstream: value }),
				options: [
					...[...alike, ...remotes.filter((each) => !alike.includes(each))].map((each) => ({
						label: each.short,
						value: each.name,
					})),
					{ label: words.say(messages.upstreamNone), value: '' },
				],
				value: upstream,
			},
		],
		command,
		primary: { disabled: isSame, label: words.say(messages.upstreamSubmit) },
		summary: words.say(messages.upstreamSummary),
		title: words.say(messages.upstreamTitle, { branch: branch.short }),
	};
}

/**
 * A branch that finished work goes into and that has what another one changed, although its commits
 * are not there, as after a squash merge.
 */
function lineWithContent(
	{ history, reads }: GraphDialogView,
	{ commit, row }: GraphPoint,
	deleted: readonly GraphReference[],
): GraphReference | null {
	const { graph, index } = history;
	return (
		mainLines(history)
			.map((line) => latestOf(history, line))
			.filter((line) => line !== null)
			.find((line) => {
				const base = commonAncestor(graph.commits, index.rowOf(line.commit), row);
				if (base === NO_ROW || deleted.includes(line)) return false;
				const parted = { base: index.nameOf(base), there: line.commit, tip: commit };
				return contentOn(reads, parted) === 'there';
			}) ?? null
	);
}

/** The commits a deletion would lose. */
export function lostCommitsBlock(
	view: GraphDialogView,
	commits: readonly string[],
): GraphDialogBlock {
	return commitsBlock(view, commits, {
		id: 'commits',
		text: view.words.say(messages.deleteLost, { count: commits.length }),
		tone: 'danger',
	});
}

/** What becomes of a branch's commits once it is deleted, and whether that loses any. */
function deletionBlock(
	view: GraphDialogView,
	commits: BranchCommits,
	main: GraphReference | null,
): GraphDialogBlock {
	const { words } = view;
	if (commits.kind === 'only' && main === null) return lostCommitsBlock(view, commits.commits);
	const by = commits.kind === 'kept' ? commits.by : null;
	const kept =
		by === null
			? words.say(messages.deleteHeld)
			: words.say(messages.deleteMerged, { other: by.short });
	return {
		id: 'commits',
		kind: 'note',
		text: main === null ? kept : words.say(messages.deleteContent, { main: main.short }),
		tone: 'plain',
	};
}

/** The remote branch that can go with a branch: the one it follows, unless that is the main one. */
export function deletableUpstream(
	history: ReadHistory,
	branch: GraphReference,
): GraphReference | null {
	const upstream = upstreamOf(history, branch);
	return upstream === null || history.references.main.includes(upstream) ? null : upstream;
}

export interface DeleteBranchChoices {
	/** Whether the remote branch it follows goes too. */
	readonly remote: boolean;
}

export function describeDeleteBranch(
	view: GraphDialogView,
	point: NamedPoint,
	{ remote }: DeleteBranchChoices,
	change: Change<DeleteBranchChoices>,
): GraphDialogContent {
	const { history, words } = view;
	const { reference } = point;
	const upstream = deletableUpstream(history, reference);
	const deleted = remote && upstream !== null ? [reference, upstream] : [reference];
	const commits = commitsOnlyOn(history, point, deleted);
	const main = commits.kind === 'only' ? lineWithContent(view, point, deleted) : null;
	return {
		blocks: [
			deletionBlock(view, commits, main),
			...(upstream === null
				? []
				: [
						{
							checked: remote,
							hint: remote ? words.say(messages.deleteRemoteHint) : undefined,
							id: 'remote',
							kind: 'check' as const,
							label: words.say(messages.deleteRemote, { upstream: upstream.short }),
							onChange: (checked: boolean) => change({ remote: checked }),
						},
					]),
		],
		command: gitCommands(
			gitCommand('branch', deletionNeedsForce(history, point) ? '-D' : '-d', reference.short),
			remote &&
				upstream !== null &&
				gitCommand('push', upstream.remote, '--delete', upstream.local),
		),
		primary: {
			destructive: commits.kind === 'only' && main === null,
			label: words.say(messages.deleteSubmit),
		},
		summary: null,
		title: words.say(messages.deleteTitle, { name: reference.short }),
	};
}

/** Deleting a branch on its remote, which everyone who uses it loses. */
export function describeDeleteRemoteBranch(
	view: GraphDialogView,
	point: NamedPoint,
): GraphDialogContent {
	const { history, words } = view;
	const { reference } = point;
	const commits = commitsOnlyOn(history, point, [reference]);
	const main = commits.kind === 'only' ? lineWithContent(view, point, [reference]) : null;
	return {
		blocks: [deletionBlock(view, commits, main)],
		command: gitCommand('push', reference.remote, '--delete', reference.local),
		primary: { destructive: true, label: words.say(messages.deleteSubmit) },
		summary: words.say(messages.deleteRemoteHint),
		title: words.say(messages.deleteTitle, { name: reference.short }),
	};
}

export interface MoveBranchChoices {
	/** The full name of the branch that moves. */
	readonly branch: string;
}

/** Null once the branch chosen can no longer move there. */
export function describeMoveBranch(
	view: GraphDialogView,
	to: GraphPoint,
	{ branch }: MoveBranchChoices,
	/** Null where the branch is given, so that none is to be chosen. */
	change: Change<MoveBranchChoices> | null,
): GraphDialogContent | null {
	const { history, words } = view;
	const from = referencePoint(history, branch);
	const branches = movableBranches(history, to.commit);
	const moving = branches.find(({ name }) => name === branch);
	if (from === null || moving === undefined) return null;
	const left = commitsLeftBehind(history, { ...from, reference: moving }, to);
	const lost = left.lost.length > 0;
	const comes = history.distances.between(to.commit, from.commit)?.ahead ?? 0;
	const names = { branch: moving.short, name: words.point(to) };
	return {
		blocks: [
			...(change === null
				? []
				: [
						{
							id: 'branch',
							kind: 'choice' as const,
							label: words.say(messages.moveBranch),
							onChange: (value: string) => change({ branch: value }),
							options: branches.map(({ name, short }) => ({ label: short, value: name })),
							value: branch,
						},
					]),
			...(left.commits.length === 0
				? []
				: [
						commitsBlock(view, left.commits, {
							after: keptWords(view, left, moving.short),
							id: 'commits',
							text: words.say(messages.resetLeaves, {
								branch: moving.short,
								count: left.commits.length,
							}),
							tone: lost ? 'danger' : 'plain',
						}),
					]),
		],
		command: gitCommand('branch', '-f', moving.short, typedRevision(history, to)),
		primary: { destructive: lost, label: words.say(messages.moveSubmit) },
		summary:
			change === null && comes > 0
				? words.say(messages.resetComes, { ...names, count: comes })
				: null,
		title:
			change === null
				? words.say(comes === 0 ? messages.resetBack : messages.resetTo, names)
				: words.say(messages.moveTitle, names),
	};
}

export interface BlockedSwitchChoices {
	/** Whether the changes come along; otherwise they wait in a stash. */
	readonly along: boolean;
}

/** A switch that would overwrite uncommitted changes. */
export function describeBlockedSwitch(
	view: GraphDialogView,
	{
		checkout,
		files,
		name,
	}: {
		/** The switch as a command. */
		readonly checkout: string;
		readonly files: readonly string[];
		readonly name: string;
	},
	{ along }: BlockedSwitchChoices,
	change: Change<BlockedSwitchChoices>,
): GraphDialogContent {
	const { words } = view;
	const text = words.say(messages.blockedSummary, { count: files.length, name });
	return {
		blocks: [
			files.length === 0
				? { id: 'files', kind: 'note', text, tone: 'plain' }
				: filesBlock(view, files, { id: 'files', text, tone: 'plain' }),
			{
				id: 'how',
				kind: 'ways',
				label: words.say(messages.dialogHow),
				options: [
					{
						choose: () => change({ along: true }),
						chosen: along,
						detail: words.say(messages.blockedAlongDetail),
						id: 'along',
						label: words.say(messages.blockedAlong),
					},
					{
						choose: () => change({ along: false }),
						chosen: !along,
						detail: words.say(messages.blockedLeaveDetail),
						id: 'leave',
						label: words.say(messages.blockedLeave),
						term: words.say(messages.wordStash),
					},
				],
			},
		],
		command: gitCommands(
			gitCommand('stash', 'push', '-u'),
			checkout,
			along && gitCommand('stash', 'pop'),
		),
		primary: { label: words.say(messages.lookSubmit) },
		summary: null,
		title: words.say(messages.blockedTitle),
	};
}
