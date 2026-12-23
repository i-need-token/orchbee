import { gitGraphOperationsMessages, type MessageDescriptor } from '@orchbee/i18n';

import {
	filePathName,
	filePathParent,
	relativeFilePath,
	type FilePathRules,
	type GitMergePreview,
	type GitRepositorySummary,
	type GitRewriteStep,
} from '../../../file-session';
import { scmBranchName, scmRefName } from '../../../source-control';
import type { GraphReference } from '../../model/graphReferences';
import type { ReadHistory } from '../../model/shown-history';
import type { LeftBehind } from '../facts/commits-left-behind';
import { localHolders } from '../facts/localHolders';
import { sharedCommits } from '../facts/push-state';
import type { GraphRead, GraphReads } from '../GraphReads';
import type { GraphDialogBlock, GraphDialogFile } from '../types/graph-dialog';
import { MISSING_NAME } from './git-command-line';
import type { GraphWords } from './graphWords';

const messages = gitGraphOperationsMessages;

/** How many commits or files a list names; one more takes the room that saying so would. */
const LISTED = 5;
/** How much of what a person wrote and chose one request can hold; what it is about needs the rest. */
const REQUEST_BYTES = 15 * 1024;

/** What a dialog is described from: the repository as the graph shows it, and what is read for it. */
export interface GraphDialogView {
	readonly history: ReadHistory;
	/** Where the files are, and how their machine writes paths; null before it said so. */
	readonly place: { readonly repository: string; readonly rules: FilePathRules | null };
	readonly reads: GraphReads;
	readonly summary: GitRepositorySummary | null;
	readonly words: GraphWords;
}

/** Whether files that Git follows have changes, which a rebase has to set aside. */
export function hasTrackedChanges(summary: GitRepositorySummary | null): boolean {
	if (summary === null) return false;
	const { index, merge, workingTree } = summary.counts;
	return index + merge + workingTree > 0;
}

function listed<Item>(items: readonly Item[]): {
	readonly more: number;
	readonly shown: readonly Item[];
} {
	const shown = items.length <= LISTED + 1 ? items : items.slice(0, LISTED);
	return { more: items.length - shown.length, shown };
}

export function commitsBlock(
	{ reads }: GraphDialogView,
	commits: readonly string[],
	block: Pick<Extract<GraphDialogBlock, { kind: 'commits' }>, 'after' | 'id' | 'text' | 'tone'>,
): GraphDialogBlock {
	const { more, shown } = listed(commits);
	return { ...block, commits: reads.commits(shown), kind: 'commits', more };
}

/** A file by its whole path, or as Git names it below the repository, always with `/`. */
function listedFile(
	path: string,
	{ repository, rules }: GraphDialogView['place'],
): GraphDialogFile {
	if (rules === null) return { folder: '', name: path };
	const native = rules.separator === '/' ? path : path.replaceAll('/', rules.separator);
	const below = relativeFilePath(native, repository, rules);
	return { folder: filePathParent(below, rules) ?? '', name: filePathName(below, rules) };
}

export function filesBlock(
	{ place }: GraphDialogView,
	paths: readonly string[],
	block: Pick<Extract<GraphDialogBlock, { kind: 'files' }>, 'id' | 'text' | 'tone'> & {
		/** How many there are, when `paths` holds only the first of them. */
		readonly count?: number | undefined;
	},
): GraphDialogBlock {
	const { count = paths.length, id, text, tone } = block;
	const { shown } = listed(paths);
	return {
		files: shown.map((path) => listedFile(path, place)),
		id,
		kind: 'files',
		more: Math.max(count, paths.length) - shown.length,
		text,
		tone,
	};
}

/**
 * Whether an act will conflict, as soon as that is known. A merge, a cherry-pick and a revert of one
 * commit are tried out, so what they say is `sure`; for a rebase the merge is only a likeness.
 */
export function previewBlock(
	view: GraphDialogView,
	preview: GraphRead<GitMergePreview>,
	sure: boolean,
): GraphDialogBlock {
	const { words } = view;
	const note = (message: MessageDescriptor, busy = false): GraphDialogBlock => ({
		busy,
		id: 'preview',
		kind: 'note',
		text: words.say(message),
		tone: 'plain',
	});
	if (preview.kind === 'reading') return note(messages.previewBusy, true);
	if (preview.kind === 'failed') return note(messages.previewFailed);
	const { count, paths, state } = preview.value;
	switch (state) {
		case 'clean':
			return note(sure ? messages.previewClean : messages.previewProbablyClean);
		case 'unsupported':
			return note(messages.previewUnsupported);
		case 'conflicts': {
			const message = sure ? messages.previewConflicts : messages.previewProbably;
			return filesBlock(view, paths, {
				count,
				id: 'preview',
				text: words.say(message, { count }),
				tone: 'warning',
			});
		}
	}
}

/** How a sentence speaks of commits of which someone has all, or only some. */
function commitsKind(count: number, all: boolean): 'all' | 'one' | 'some' {
	if (count === 1) return 'one';
	return all ? 'all' : 'some';
}

/** Warns before a branch loses or makes again commits that a remote has already. */
export function sharedBlocks(
	{ history, words }: GraphDialogView,
	branch: GraphReference,
	commits: readonly string[],
): readonly GraphDialogBlock[] {
	const shared = sharedCommits(history, branch, commits);
	if (shared === null) return [];
	const { count, pushed, remote } = shared;
	// Where only other branches of the remote have them, a push goes forward as any: they are there twice.
	const message = pushed ? messages.sharedRewrite : messages.sharedCopies;
	return [
		{
			id: 'shared',
			kind: 'note',
			text: words.say(message, {
				branch: branch.short,
				count,
				kind: commitsKind(commits.length, count === commits.length),
				remote,
			}),
			tone: 'warning',
		},
	];
}

/**
 * Warns before a branch makes commits again that others have already: a remote, or else other
 * branches here, which keep the ones there were.
 */
export function remadeBlocks(
	view: GraphDialogView,
	branch: GraphReference,
	commits: readonly string[],
): readonly GraphDialogBlock[] {
	const { history, words } = view;
	const shared = sharedBlocks(view, branch, commits);
	const holders = shared.length > 0 ? null : localHolders(history, branch, commits);
	if (holders === null) return shared;
	const { all, branches } = holders;
	const [first = '', ...others] = branches.map(({ short }) => short);
	const more =
		others.length > 1 ? [words.say(messages.sharedOthers, { count: others.length })] : others;
	return [
		{
			id: 'shared',
			kind: 'note',
			text: words.say(messages.sharedLocal, {
				branches: branches.length,
				kind: commitsKind(commits.length, all),
				names: words.list([first, ...more]),
			}),
			tone: 'warning',
		},
	];
}

/** Who still has the commits a branch leaves, and how to get back the ones nobody has. */
export function keptWords(
	{ words }: GraphDialogView,
	{ commits, keeper, lost }: LeftBehind,
	branch: string,
): string {
	const count = commits.length;
	const [first = ''] = lost;
	if (keeper !== null) return words.say(messages.keptAll, { count, name: keeper.short });
	if (lost.length === 0) return words.say(messages.keptOthers, { count });
	return lost.length === count
		? words.say(messages.keptLost, { branch, count })
		: words.say(messages.keptSome, { branch, lost: lost.length, name: words.commit(first) });
}

/** Says that uncommitted changes are put aside and brought back, where Git has to have it so. */
export function setAsideBlocks({ summary, words }: GraphDialogView): readonly GraphDialogBlock[] {
	return hasTrackedChanges(summary)
		? [
				{
					id: 'aside',
					kind: 'note',
					text: words.say(messages.autostashNote),
					tone: 'plain',
				},
			]
		: [];
}

/** A name typed for a new branch or tag, as Git will have it. */
interface CheckedName {
	readonly block: Pick<Extract<GraphDialogBlock, { kind: 'text' }>, 'hint' | 'missing' | 'problem'>;
	/** What already has the name. */
	readonly existing: GraphReference | null;
	readonly name: string;
	/** The name in a command, or what stands for one that is still missing. */
	readonly typed: string;
}

/** Whether Git can have a branch or tag of this name, which replaces what it refuses in names. */
export function checkedName(
	{ history, words }: GraphDialogView,
	kind: 'branch' | 'tag',
	text: string,
	own: string | null = null,
): CheckedName {
	const name = kind === 'branch' ? scmBranchName(text) : scmRefName(text);
	const typed = name === '' ? MISSING_NAME : name;
	if (name === '') {
		return { block: { missing: words.say(messages.nameEmpty) }, existing: null, name, typed };
	}
	const others = history.references.all.filter(
		(reference) => reference.kind === kind && reference.short !== own,
	);
	const existing = others.find(({ short }) => short === name) ?? null;
	const problem = (message: MessageDescriptor, values: Record<string, string>): CheckedName => ({
		block: { problem: words.say(message, values) },
		existing,
		name,
		typed,
	});
	if (existing !== null) return problem(messages.nameExists, { name });
	// Git keeps names as files in folders, so none can also be the folder of another.
	const beside = others.find(
		({ short }) => short.startsWith(`${name}/`) || name.startsWith(`${short}/`),
	);
	if (beside !== undefined) return problem(messages.nameBeside, { other: beside.short });
	return {
		block: name === text.trim() ? {} : { hint: words.say(messages.nameBecomes, { name }) },
		existing,
		name,
		typed,
	};
}

/** Whether one request can hold a message, or steps with theirs. */
export function fitsRequest(given: string | readonly GitRewriteStep[]): boolean {
	return new TextEncoder().encode(JSON.stringify(given)).length <= REQUEST_BYTES;
}

/** What is wrong with a message a commit cannot do without; `given` is all that goes along with it. */
export function checkedMessage(
	{ words }: GraphDialogView,
	text: string | null,
	given: string | readonly GitRewriteStep[] = text ?? '',
): Pick<Extract<GraphDialogBlock, { kind: 'text' }>, 'missing' | 'problem'> {
	if (text === null || text.trim() === '') return { missing: words.say(messages.messageEmpty) };
	return fitsRequest(given) ? {} : { problem: words.say(messages.messageLong) };
}
