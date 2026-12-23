import { gitGraphOperationsMessages } from '@orchbee/i18n';

import type { MergeFacts, PullFacts, RebaseFacts } from '../facts/join-facts';
import type { GraphDialogBlock, GraphDialogContent } from '../types/graph-dialog';
import { typedRevision } from './branch-dialogs';
import { gitCommand, gitCommands, MISSING_MESSAGE } from './git-command-line';
import {
	checkedMessage,
	commitsBlock,
	hasTrackedChanges,
	previewBlock,
	setAsideBlocks,
	remadeBlocks,
	type GraphDialogView,
} from './graph-dialog-parts';

const messages = gitGraphOperationsMessages;

export interface MergeChoices {
	/** Whether a branch that could just move forward gets a merge commit all the same. */
	readonly always: boolean;
	readonly autostash: boolean;
	/** The one commit's message; null until it was typed. */
	readonly message: string | null;
	/** An ordinary merge, everything in one commit, or a merge left for the person to commit. */
	readonly way: 'merge' | 'squash' | 'stage';
}

/** The message everything in one commit starts with: that of the only one there is, or none yet. */
export function squashMessage(
	{ reads }: GraphDialogView,
	{ brings, theirs }: MergeFacts,
	typed: string | null,
): string | null {
	if (typed !== null || brings > 1) return typed ?? '';
	const details = reads.details(theirs.commit);
	if (details.kind === 'reading') return null;
	return details.kind === 'read' ? details.value.message : '';
}

export function describeMerge(
	view: GraphDialogView,
	facts: MergeFacts,
	{ always, autostash, message, way }: MergeChoices,
	change: (changed: Partial<MergeChoices>) => void,
): GraphDialogContent {
	const { history, reads, summary, words } = view;
	const { brings, forward, head, theirs } = facts;
	const branch = head.reference.short;
	const name = words.point(theirs);
	const revision = typedRevision(history, theirs);
	const text = squashMessage(view, facts, message);
	const aside = hasTrackedChanges(summary);
	const stashed = aside && autostash ? '--autostash' : null;
	const brought = words.say(messages.mergeSummary, { branch, count: brings });
	const commands = {
		merge: gitCommand('merge', stashed, forward && always && '--no-ff', revision),
		squash: gitCommands(
			gitCommand('merge', stashed, '--squash', revision),
			gitCommand('commit', '-m', text === null || text.trim() === '' ? MISSING_MESSAGE : text),
		),
		stage: gitCommand('merge', stashed, '--no-ff', '--no-commit', revision),
	};
	const option = (
		id: MergeChoices['way'],
		label: string,
		detail: string,
		term?: string,
	): Extract<GraphDialogBlock, { kind: 'ways' }>['options'][number] => ({
		choose: () => change({ way: id }),
		chosen: way === id,
		detail,
		id,
		label,
		term,
	});
	return {
		blocks: [
			// A branch that only moves forward has nothing that could conflict.
			...(forward
				? []
				: [previewBlock(view, reads.preview({ ours: head.commit, theirs: theirs.commit }), true)]),
			{
				id: 'how',
				kind: 'ways',
				label: words.say(messages.dialogHow),
				options: [
					option(
						'merge',
						words.say(messages.mergeWayMerge),
						forward
							? words.say(messages.mergeForward, { branch, name })
							: words.say(messages.mergeWayMergeDetail),
					),
					option(
						'squash',
						words.say(messages.mergeWaySquash),
						words.say(messages.mergeWaySquashDetail, { branch, name }),
						words.say(messages.wordSquash),
					),
					option(
						'stage',
						words.say(messages.mergeWayStage),
						words.say(messages.mergeWayStageDetail),
					),
				],
			},
			...(way === 'squash'
				? [
						{
							...checkedMessage(view, text),
							id: 'message',
							kind: 'text' as const,
							label: words.say(messages.mergeMessage),
							multiline: true,
							onChange: (value: string) => change({ message: value }),
							value: text,
						},
					]
				: []),
			...(way === 'merge' && forward
				? [
						{
							checked: always,
							hint: words.say(messages.mergeAlwaysHint),
							id: 'always',
							kind: 'check' as const,
							label: words.say(messages.mergeAlways),
							onChange: (checked: boolean) => change({ always: checked }),
						},
					]
				: []),
			...(aside
				? [
						{
							checked: autostash,
							hint: words.say(messages.autostashHint),
							id: 'autostash',
							kind: 'check' as const,
							label: words.say(messages.autostashLabel),
							onChange: (checked: boolean) => change({ autostash: checked }),
						},
					]
				: []),
		],
		command: commands[way],
		primary: { label: words.say(messages.mergeSubmit) },
		summary: brought,
		title: words.say(messages.mergeTitle, { branch, name }),
	};
}

/** What a rebase does to the branch's own commits that a person may not expect. */
function rebasedBlocks(
	view: GraphDialogView,
	{ head, merges, moved }: RebaseFacts,
): readonly GraphDialogBlock[] {
	return [
		...(merges === 0
			? []
			: [
					{
						id: 'merges',
						kind: 'note' as const,
						text: view.words.say(messages.rebaseMerges, { count: merges }),
						tone: 'warning' as const,
					},
				]),
		...remadeBlocks(view, head.reference, moved),
	];
}

/** Putting the branch checked out on top of a commit, which makes its own commits again. */
export function describeRebase(view: GraphDialogView, facts: RebaseFacts): GraphDialogContent {
	const { history, reads, summary, words } = view;
	const { head, moved, onto } = facts;
	const branch = head.reference.short;
	const name = words.point(onto);
	const forward = moved.length === 0;
	return {
		blocks: [
			...(forward
				? []
				: [previewBlock(view, reads.preview({ ours: onto.commit, theirs: head.commit }), false)]),
			...rebasedBlocks(view, facts),
			...setAsideBlocks(view),
		],
		command: gitCommand(
			'rebase',
			hasTrackedChanges(summary) && '--autostash',
			typedRevision(history, onto),
		),
		primary: { label: words.say(messages.rebaseSubmit) },
		summary: forward
			? words.say(messages.rebaseForward, { branch, name })
			: words.say(messages.rebaseSummary, { branch, count: moved.length, name }),
		title: words.say(messages.rebaseTitle, { branch, name }),
	};
}

export interface PullChoices {
	/** Whether a commit joins the two, or the branch's own commits are made again after the others. */
	readonly way: 'merge' | 'rebase';
}

/** Bringing in the commits of the remote branch while the one checked out has its own. */
export function describePull(
	view: GraphDialogView,
	facts: PullFacts,
	{ way }: PullChoices,
	change: (changed: Partial<PullChoices>) => void,
): GraphDialogContent {
	const { history, reads, summary, words } = view;
	const { brought, head, moved, onto, own } = facts;
	const names = { branch: head.reference.short, upstream: onto.reference.short };
	return {
		blocks: [
			{
				id: 'how',
				kind: 'ways',
				label: words.say(messages.dialogHow),
				options: [
					{
						choose: () => change({ way: 'merge' }),
						chosen: way === 'merge',
						detail: words.say(messages.pullMergeDetail),
						id: 'merge',
						label: words.say(messages.mergeWayMerge),
					},
					{
						choose: () => change({ way: 'rebase' }),
						chosen: way === 'rebase',
						detail: words.say(messages.pullRebaseDetail, { ...names, count: moved.length }),
						id: 'rebase',
						label: words.say(messages.pullRebase),
						term: words.say(messages.wordRebase),
					},
				],
			},
			// The same files conflict either way, if any do; only a merge is sure to stop at them.
			previewBlock(
				view,
				reads.preview({ ours: head.commit, theirs: onto.commit }),
				way === 'merge',
			),
			...(way === 'rebase' ? rebasedBlocks(view, facts) : []),
			...setAsideBlocks(view),
			commitsBlock(view, brought, {
				id: 'commits',
				text: words.say(messages.pullBrought, names),
				tone: 'plain',
			}),
		],
		command: gitCommand(
			way,
			hasTrackedChanges(summary) && '--autostash',
			typedRevision(history, onto),
		),
		primary: { label: words.say(messages.pullSubmit) },
		summary: words.say(messages.pullSummary, { ...names, count: brought.length, own }),
		title: words.say(messages.pullTitle, names),
	};
}
