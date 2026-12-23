import { gitGraphOperationsMessages } from '@orchbee/i18n';

import type { ReadHistory } from '../../model/shown-history';
import { commitPoint, parentRows, type GraphHead } from '../facts/graph-points';
import { mergeSides, type MergeSide } from '../facts/merge-sides';
import type { GraphDialogBlock, GraphDialogContent } from '../types/graph-dialog';
import { shortCommit } from '../utils/shortCommit';
import { gitCommand } from './git-command-line';
import { commitsBlock, previewBlock, type GraphDialogView } from './graph-dialog-parts';
import type { GraphWords } from './graphWords';

const messages = gitGraphOperationsMessages;

export interface ApplyChoices {
	/** Whether each commit is made at once; otherwise the changes stay staged. */
	readonly commit: boolean;
	/** The parent a merge's changes are taken against, from 1. */
	readonly mainline: number;
	/** Whether each new message names the commit it came from; only when copying. */
	readonly origin: boolean;
}

/** What is applied to the branch checked out: the changes of commits, or what undoes them. */
export interface AppliedCommits {
	/** In the order they are applied. */
	readonly commits: readonly string[];
	readonly head: GraphHead;
}

/** The sides of the commit applied, when it is the only one and a merge. */
export function appliedSides(
	{ history, reads }: GraphDialogView,
	{ commits }: AppliedCommits,
): readonly MergeSide[] {
	const [only, ...others] = commits;
	const point = only === undefined || others.length > 0 ? null : commitPoint(history, only);
	return point === null ? [] : mergeSides(history, point, reads.subject(point.commit));
}

/** The question which side of a merge counts, each named by its branch or else by its last commit. */
function sideBlocks(
	words: GraphWords,
	sides: readonly MergeSide[],
	{
		label,
		mainline,
		onChange,
	}: {
		readonly label: string;
		readonly mainline: number;
		readonly onChange: (mainline: number) => void;
	},
): readonly GraphDialogBlock[] {
	if (sides.length === 0) return [];
	const named = (branch: string | null, commit: string | undefined): string =>
		branch === null ? words.commit(commit ?? '') : words.name(branch);
	return [
		{
			id: 'side',
			kind: 'ways',
			label,
			options: sides.map((side) => {
				const other = sides.find(({ mainline: place }) => place !== side.mainline);
				return {
					choose: () => onChange(side.mainline),
					chosen: side.mainline === mainline,
					detail: words.say(messages.sideDetail, { name: words.commit(side.parent) }),
					id: String(side.mainline),
					label: words.say(messages.sideLabel, {
						name: named(side.into, side.parent),
						other: named(side.from, other?.parent),
					}),
				};
			}),
		},
	];
}

/** The commit a single one is compared with: the parent chosen of a merge, or its only one. */
function comparedWith(
	history: ReadHistory,
	commit: string,
	sides: readonly MergeSide[],
	mainline: number,
): string | null {
	const side = sides.find((each) => each.mainline === mainline);
	if (side !== undefined) return side.parent;
	const [parent = -1] = parentRows(history, history.index.rowOf(commit));
	return parent < 0 ? null : history.index.nameOf(parent);
}

/** Copying commits onto the branch checked out. */
export function describePick(
	view: GraphDialogView,
	applied: AppliedCommits,
	{ commit, mainline, origin }: ApplyChoices,
	change: (changed: Partial<ApplyChoices>) => void,
): GraphDialogContent {
	const { history, reads, words } = view;
	const { commits, head } = applied;
	const branch = head.reference.short;
	const count = commits.length;
	const [first = ''] = commits;
	const sides = appliedSides(view, applied);
	const base = count > 1 ? null : comparedWith(history, first, sides, mainline);
	return {
		blocks: [
			...(count > 1
				? [
						commitsBlock(view, commits, {
							after: words.say(messages.pickPause),
							id: 'commits',
							text: words.say(messages.dialogCommits),
							tone: 'plain',
						}),
					]
				: []),
			...sideBlocks(words, sides, {
				label: words.say(messages.pickSide),
				mainline,
				onChange: (chosen) => change({ mainline: chosen }),
			}),
			...(base === null
				? []
				: [previewBlock(view, reads.preview({ base, ours: head.commit, theirs: first }), true)]),
			{
				checked: commit,
				hint: commit ? undefined : words.say(messages.commitStagedHint),
				id: 'commit',
				kind: 'check',
				label: words.say(messages.commitStraightAway),
				onChange: (checked) => change({ commit: checked }),
			},
			// Only a commit made at once has a message to say it in.
			...(commit
				? [
						{
							checked: origin,
							id: 'origin',
							kind: 'check' as const,
							label: words.say(messages.pickOrigin),
							onChange: (checked: boolean) => change({ origin: checked }),
						},
					]
				: []),
		],
		command: gitCommand(
			'cherry-pick',
			...(sides.length > 0 ? ['-m', String(mainline)] : []),
			commit && origin && '-x',
			!commit && '--no-commit',
			...commits.map(shortCommit),
		),
		primary: { label: words.say(messages.pickSubmit, { count }) },
		summary: words.say(messages.pickSummary, { branch, count }),
		title: words.say(messages.pickTitle, { branch, count, name: words.commit(first) }),
	};
}

/** Adding commits that take back what earlier ones changed. */
export function describeRevert(
	view: GraphDialogView,
	applied: AppliedCommits,
	{ commit, mainline }: ApplyChoices,
	change: (changed: Partial<ApplyChoices>) => void,
): GraphDialogContent {
	const { history, reads, words } = view;
	const { commits, head } = applied;
	const count = commits.length;
	const [first = ''] = commits;
	const sides = appliedSides(view, applied);
	const back = count > 1 ? null : comparedWith(history, first, sides, mainline);
	return {
		blocks: [
			...(count > 1
				? [
						commitsBlock(view, commits, {
							after: words.say(messages.revertPause),
							id: 'commits',
							text: words.say(messages.dialogCommits),
							tone: 'plain',
						}),
					]
				: []),
			...sideBlocks(words, sides, {
				label: words.say(messages.revertSide),
				mainline,
				onChange: (chosen) => change({ mainline: chosen }),
			}),
			// The latest commit always comes off as it went on.
			...(back === null || first === head.commit
				? []
				: [
						previewBlock(
							view,
							reads.preview({ base: first, ours: head.commit, theirs: back }),
							true,
						),
					]),
			{
				checked: commit,
				hint: commit ? undefined : words.say(messages.commitStagedHint),
				id: 'commit',
				kind: 'check',
				label: words.say(messages.commitStraightAway),
				onChange: (checked) => change({ commit: checked }),
			},
		],
		command: gitCommand(
			'revert',
			...(sides.length > 0 ? ['-m', String(mainline)] : []),
			!commit && '--no-commit',
			...commits.map(shortCommit),
		),
		primary: { label: words.say(messages.revertSubmit) },
		summary: words.say(messages.revertSummary, { count }),
		title: words.say(messages.revertTitle, { count, name: words.commit(first) }),
	};
}
