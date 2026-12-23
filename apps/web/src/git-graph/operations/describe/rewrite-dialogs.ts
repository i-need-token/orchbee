import { gitGraphOperationsMessages } from '@orchbee/i18n';

import type { GitRewriteStep } from '../../../file-session';
import { commitsTakenFrom } from '../facts/commits-left-behind';
import { parentRows } from '../facts/graph-points';
import type { RewriteRange } from '../facts/rewriteRange';
import type { GraphDialogBlock, GraphDialogContent, GraphPlanRow } from '../types/graph-dialog';
import { shortCommit } from '../utils/shortCommit';
import { gitCommand } from './git-command-line';
import {
	checkedMessage,
	commitsBlock,
	fitsRequest,
	hasTrackedChanges,
	keptWords,
	previewBlock,
	remadeBlocks,
	setAsideBlocks,
	sharedBlocks,
	type GraphDialogView,
} from './graph-dialog-parts';

const messages = gitGraphOperationsMessages;

/** What making older commits again says besides: who has them already, and what is set aside. */
function rewriteBlocks(
	view: GraphDialogView,
	range: RewriteRange,
	rewritten: readonly string[] = range.commits,
): readonly GraphDialogBlock[] {
	return [...remadeBlocks(view, range.head.reference, rewritten), ...setAsideBlocks(view)];
}

/** Git changes older commits by going through all of them from the one before the oldest. */
function rewriteCommand({ summary }: GraphDialogView, { base }: RewriteRange): string {
	return gitCommand(
		'rebase',
		'-i',
		hasTrackedChanges(summary) && '--autostash',
		base === null ? '--root' : shortCommit(base),
	);
}

export interface MessageChoices {
	/** Null until it was changed. */
	readonly message: string | null;
}

/** The message of a commit as it is written now; null while the old one is read. */
export function editedMessage(
	{ reads }: Pick<GraphDialogView, 'reads'>,
	commit: string,
	typed: string | null,
): string | null {
	if (typed !== null) return typed;
	const details = reads.details(commit);
	if (details.kind === 'reading') return null;
	return details.kind === 'read' ? details.value.message : '';
}

/** Changing the message of one commit. */
export function describeReword(
	view: GraphDialogView,
	range: RewriteRange,
	commit: string,
	{ message }: MessageChoices,
	change: (changed: Partial<MessageChoices>) => void,
): GraphDialogContent {
	const { words } = view;
	const text = editedMessage(view, commit, message);
	return {
		blocks: [
			{
				...checkedMessage(view, text),
				asks: true,
				id: 'message',
				kind: 'text',
				label: words.say(messages.dialogMessage),
				multiline: true,
				onChange: (value) => change({ message: value }),
				value: text,
			},
			...rewriteBlocks(view, range),
		],
		command: rewriteCommand(view, range),
		primary: { label: words.say(messages.rewordSubmit) },
		summary: null,
		title: words.say(messages.rewordTitle, { name: words.commit(commit) }),
	};
}

/** The messages of several commits one after the other, the oldest first; null while they are read. */
export function joinedMessage(
	{ reads }: Pick<GraphDialogView, 'reads'>,
	commits: readonly string[],
	typed: string | null,
): string | null {
	if (typed !== null) return typed;
	const details = [...commits].reverse().map((commit) => reads.details(commit));
	if (details.some(({ kind }) => kind === 'reading')) return null;
	return details
		.flatMap((read) => (read.kind === 'read' ? [read.value.message.trim()] : []))
		.join('\n\n');
}

/** Commits that follow one another, the latest first, as the steps that make one of them. */
export function combineSteps(
	commits: readonly string[],
	message: string,
): readonly GitRewriteStep[] {
	return [...commits].reverse().map((commit, place) => {
		if (commit === commits[0]) return { action: 'squash', commit, message };
		return { action: place === 0 ? 'pick' : 'fixup', commit };
	});
}

/** Making one commit of several that follow one another, `commits` being the latest first. */
export function describeCombine(
	view: GraphDialogView,
	range: RewriteRange,
	commits: readonly string[],
	{ message }: MessageChoices,
	change: (changed: Partial<MessageChoices>) => void,
): GraphDialogContent {
	const { words } = view;
	const count = commits.length;
	const text = joinedMessage(view, commits, message);
	return {
		blocks: [
			commitsBlock(view, commits, {
				id: 'commits',
				text: words.say(messages.dialogCommits),
				tone: 'plain',
			}),
			{
				...checkedMessage(view, text, combineSteps(commits, text ?? '')),
				asks: true,
				id: 'message',
				kind: 'text',
				label: words.say(messages.combineMessage),
				multiline: true,
				onChange: (value) => change({ message: value }),
				value: text,
			},
			...rewriteBlocks(view, range),
		],
		command: rewriteCommand(view, range),
		primary: { label: words.say(messages.combineSubmit) },
		summary: null,
		title: words.say(messages.combineTitle, { count }),
	};
}

/** Taking commits out of a branch, with what they changed; `commits` is the latest first. */
export function describeRemove(
	view: GraphDialogView,
	range: RewriteRange,
	commits: readonly string[],
): GraphDialogContent {
	const { history, reads, words } = view;
	const { commit: head, reference } = range.head;
	const { index } = history;
	const count = commits.length;
	const branch = reference.short;
	const [latest = ''] = commits;
	const rows = commits.map((commit) => index.rowOf(commit));
	const [parent = -1] = parentRows(history, index.rowOf(latest));
	const kept = keptWords(view, commitsTakenFrom(history, reference, rows), branch);
	return {
		blocks: [
			...(count === 1
				? [{ id: 'kept', kind: 'note' as const, text: kept, tone: 'plain' as const }]
				: [
						commitsBlock(view, commits, {
							after: kept,
							id: 'commits',
							text: words.say(messages.dialogCommits),
							tone: 'plain',
						}),
					]),
			// Taking one out is as undoing it, except that the latest always comes off as it went on.
			...(count === 1 && latest !== head && parent >= 0
				? [
						previewBlock(
							view,
							reads.preview({
								base: latest,
								ours: head,
								theirs: index.nameOf(parent),
							}),
							false,
						),
					]
				: []),
			// Which branches here still have them is said above.
			...sharedBlocks(view, reference, range.commits),
			...setAsideBlocks(view),
		],
		command: rewriteCommand(view, range),
		primary: { destructive: true, label: words.say(messages.removeSubmit, { count }) },
		summary: words.say(messages.removeSummary, { count }),
		title: words.say(messages.removeTitle, { branch, count, name: words.commit(latest) }),
	};
}

/** What becomes of one commit of a history that is being edited. */
export interface PlannedCommit {
	readonly action: GitRewriteStep['action'];
	readonly commit: string;
	/** The new message of a `reword`; null until it was changed. */
	readonly message: string | null;
}

export interface PlanChoices {
	/** The newest first, as the graph shows them. */
	readonly plan: readonly PlannedCommit[];
}

/** The plan that leaves every commit as it is. */
export function unchangedPlan({ commits }: RewriteRange): readonly PlannedCommit[] {
	return commits.map((commit) => ({ action: 'pick', commit, message: null }));
}

/** Moves a commit of a plan to stand above another, or last for null. */
function movedPlan(
	plan: readonly PlannedCommit[],
	commit: string,
	before: string | null,
): readonly PlannedCommit[] {
	const moving = plan.find((each) => each.commit === commit);
	if (moving === undefined || before === commit) return plan;
	const others = plan.filter((each) => each !== moving);
	const place = others.findIndex((each) => each.commit === before);
	return place === -1
		? [...others, moving]
		: [...others.slice(0, place), moving, ...others.slice(place)];
}

/** The commits a plan makes again: Git leaves the oldest ones alone until the first that changes. */
export function rewrittenBy(
	{ commits }: RewriteRange,
	plan: readonly PlannedCommit[],
): readonly string[] {
	const joins = (place: number): boolean => {
		const action = plan[place]?.action;
		return action === 'fixup' || action === 'squash';
	};
	let end = commits.length;
	while (end > 0) {
		const last = plan[end - 1];
		if (last?.action !== 'pick' || last.commit !== commits[end - 1] || joins(end - 2)) break;
		end -= 1;
	}
	return commits.slice(0, end);
}

/** A plan as it changes anything: a message that was to change and is the same makes no new commit. */
export function effectivePlan(
	view: Pick<GraphDialogView, 'reads'>,
	plan: readonly PlannedCommit[],
): readonly PlannedCommit[] {
	const isSame = ({ commit, message }: PlannedCommit): boolean =>
		editedMessage(view, commit, message) === editedMessage(view, commit, null);
	return plan.map((planned) =>
		planned.action === 'reword' && isSame(planned) ? { ...planned, action: 'pick' } : planned,
	);
}

/** A plan as the steps Git takes, the oldest commit first. */
export function planSteps(
	view: Pick<GraphDialogView, 'reads'>,
	plan: readonly PlannedCommit[],
): readonly GitRewriteStep[] {
	return [...plan]
		.reverse()
		.map(({ action, commit, message }) =>
			action === 'reword'
				? { action, commit, message: editedMessage(view, commit, message) ?? '' }
				: { action, commit },
		);
}

/** Editing the latest commits of a branch: their order, their messages, and which of them stay. */
export function describeEdit(
	view: GraphDialogView,
	range: RewriteRange,
	{ plan }: PlanChoices,
	change: (changed: Partial<PlanChoices>) => void,
): GraphDialogContent {
	const { reads, words } = view;
	const branch = range.head.reference.short;
	const kept = plan.filter(({ action }) => action !== 'drop');
	const lowest = kept.at(-1);
	const alone = plan.filter(({ action }) => action === 'reword').length === 1;
	const long = words.say(alone ? messages.messageLong : messages.messageLongTogether);
	const fits = fitsRequest(planSteps(view, plan));
	const problemOf = ({ action, commit }: PlannedCommit, text: string | null): string | null => {
		if (kept.length === 0) {
			return commit === plan[0]?.commit ? words.say(messages.editNoneLeft) : null;
		}
		if (action === 'reword') {
			const { missing } = checkedMessage(view, text);
			return missing ?? (fits ? null : long);
		}
		return commit === lowest?.commit && (action === 'squash' || action === 'fixup')
			? words.say(messages.editNoneBelow)
			: null;
	};
	const set = (commit: string, changed: Partial<PlannedCommit>): void =>
		change({
			plan: plan.map((each) => (each.commit === commit ? { ...each, ...changed } : each)),
		});
	return {
		blocks: [
			{
				id: 'plan',
				kind: 'plan',
				label: words.say(messages.dialogCommits),
				onAct: (commit, action) => set(commit, { action }),
				onMessage: (commit, message) => set(commit, { message }),
				onMove: (commit, before) => change({ plan: movedPlan(plan, commit, before) }),
				rows: plan.map((planned): GraphPlanRow => {
					const { action, commit } = planned;
					const text = action === 'reword' ? editedMessage(view, commit, planned.message) : null;
					return {
						action,
						commit,
						message: text,
						problem: problemOf(planned, text),
						subject: reads.subject(commit),
					};
				}),
			},
			...rewriteBlocks(view, range, rewrittenBy(range, effectivePlan(view, plan))),
		],
		command: rewriteCommand(view, range),
		primary: {
			destructive: kept.length < plan.length,
			label: words.say(messages.editSubmit),
		},
		summary: words.say(messages.editSummary),
		title: words.say(messages.editTitle, { branch, count: plan.length }),
	};
}
