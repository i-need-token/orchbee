import type {
	AgentConversation,
	ConversationApproval,
	ConversationApprovalSubject,
	ConversationFileChange,
	ConversationRequestOrigin,
	ConversationToolStep,
	ConversationTurn,
	PendingApproval,
	PendingRequest,
} from '../agent-conversation-model';
import { textAtHand } from '../agent-conversation-policy';
import { changingFile, sameFile, subjectOf } from './drawn-files';
import { withoutSpace } from './withoutSpace';

/** Whether a confirmation of `subject` may ask about `step`: one in the Agent's own words may of any. */
function asksAbout(subject: ConversationApprovalSubject, step: ConversationToolStep): boolean {
	switch (subject.kind) {
		case 'command':
			return (
				step.command !== null &&
				withoutSpace(step.command.commandLine) === withoutSpace(subject.command)
			);
		case 'create':
		case 'delete':
		case 'edit':
		case 'move':
			return step.changes.some(({ path }) => sameFile(path, subject.path));
		case 'access':
			return step.subject !== null && sameFile(step.subject, subject.path);
		case 'other':
			return true;
		case 'tool':
			return (
				subject.server === null ||
				(step.server === subject.server && step.toolName === subject.name)
			);
		// The Agent asks that before it starts, over a conversation it has yet to go on with.
		case 'trust':
			return false;
	}
}

/** The calls of `turn` that a confirmation of `subject` may ask about, in their order. */
export function stepsAskedAbout(
	turn: ConversationTurn,
	subject: ConversationApprovalSubject,
): readonly ConversationToolStep[] {
	const steps = turn.items.flatMap((item) =>
		item.kind === 'tool' && item.subagent === null ? [item] : [],
	);
	return subject.kind === 'create' || subject.kind === 'edit'
		? changingFile(steps, subject.path)
		: steps.filter((step) => asksAbout(subject, step));
}

/** What a confirmation of `subject` asks to do, in the words of the call it is about, `step`. */
export function calledSubject(
	subject: ConversationApprovalSubject,
	{ changes }: ConversationToolStep,
): ConversationApprovalSubject {
	const [change] = changes;
	return change !== undefined && (subject.kind === 'create' || subject.kind === 'edit')
		? subjectOf(change, subject.path)
		: subject;
}

/** The lines a diff removes and adds, without their white space, which a screen draws its own way. */
function changedLines(diff: string): readonly string[] {
	return diff
		.split('\n')
		.filter((line) => /^[-+].*\S/u.test(line))
		.map(withoutSpace);
}

/**
 * Whether `shown`, what the Agent's screen has room for of a change to a file, is a part of `whole`,
 * the change a call of its record asks for: another call may change the same file.
 */
function isPartOf(shown: ConversationFileChange, whole: ConversationFileChange): boolean {
	if (shown.diff === null || whole.diff === null) return false;
	const drawn = changedLines(textAtHand(shown.diff));
	const recorded = changedLines(textAtHand(whole.diff));
	/** The start of a long diff ends anywhere in its last line. */
	const cut = whole.diff.kind === 'deferred' ? recorded.at(-1) : undefined;
	const same = (row: string, line: string): boolean =>
		line.startsWith(row) || (line === cut && row.startsWith(line));
	return (
		drawn.every((row) => recorded.some((line) => same(row, line))) ||
		(recorded.length > 0 && recorded.every((line) => drawn.some((row) => same(row, line))))
	);
}

/** The lines of a diff's hunks, whatever line of the file each says it starts at. */
function hunkLines(diff: string): string {
	return diff
		.split('\n')
		.filter((line) => !line.startsWith('@@'))
		.join('\n');
}

/** Whether `shown`, what the Agent's screen draws of a change, is already all of `whole`. */
function isAllOf(shown: ConversationFileChange, whole: ConversationFileChange): boolean {
	return (
		shown.change === whole.change &&
		shown.diff?.kind === 'inline' &&
		whole.diff?.kind === 'inline' &&
		(shown.unshown ?? 0) === 0 &&
		hunkLines(shown.diff.text) === hunkLines(whole.diff.text)
	);
}

/**
 * `approval` with all of what `step` asks for, the call it is about. A change its screen drew whole
 * stays as it is, since a card whose content changes takes no answer for a moment.
 */
function withCall(
	approval: ConversationApproval,
	step: ConversationToolStep,
): ConversationApproval {
	const { changes, input, subject } = approval;
	if (subject.kind === 'tool')
		return input === null ? { ...approval, input: step.input } : approval;
	const [whole] = step.changes;
	const [shown] = changes;
	if (whole === undefined || (subject.kind !== 'create' && subject.kind !== 'edit')) {
		return approval;
	}
	if (shown !== undefined && !isPartOf(shown, whole)) return approval;
	return {
		...approval,
		changes: shown !== undefined && isAllOf(shown, whole) ? changes : [whole],
		subject: calledSubject(subject, step),
	};
}

/**
 * The call of `turn` the request is about: the one that waits for the answer. With that on its way it
 * is the last one dealt with where none waits any more: the record may have its outcome before the
 * Agent's screen goes on.
 */
function calledStep(
	turn: ConversationTurn,
	{ approval, state }: PendingApproval,
): ConversationToolStep | null {
	const awaited = turn.items.find(
		(item) => item.kind === 'tool' && item.status === 'awaiting-approval',
	);
	if (awaited?.kind === 'tool') return awaited;
	if (state !== 'submitting') return null;
	const dealtWith = stepsAskedAbout(turn, approval.subject).filter(
		({ status }) => status !== 'running',
	);
	return dealtWith.at(-1) ?? null;
}

/**
 * The requests with what the Agent's screen leaves out or cuts short, which the call they are about
 * in `conversation` holds: what a tool would be called with, and all of a change to a file, since
 * nobody should allow one they were shown only a part of.
 */
export function withCalls(
	requests: readonly PendingRequest[],
	conversation: AgentConversation,
): readonly PendingRequest[] {
	const last = conversation.entries.at(-1);
	if (last?.kind !== 'turn') return requests;
	return requests.map((request) => {
		if (request.kind !== 'approval' || request.origin.kind !== 'main') return request;
		const step = calledStep(last, request);
		return step === null ? request : { ...request, approval: withCall(request.approval, step) };
	});
}

/** Whether the Agent itself asks, rather than a subagent of its. */
function fromMain({ kind }: ConversationRequestOrigin): boolean {
	return kind === 'main';
}

/**
 * The conversation with the call the Agent asks the person to allow as one that waits for them, which
 * its record holds like one under way, without a result yet. The Agent asks about its calls in their
 * order, so where several do what the card in `requests` asks about, it is the first, and those it
 * made after it show once the person has dealt with it: they may wait for a question of their own.
 * A subagent keeps its card, since it goes on by itself; in its own conversation, `asks` tells which
 * requests are its own.
 */
export function withAwaitedStep(
	conversation: AgentConversation,
	requests: readonly PendingRequest[],
	asks: (origin: ConversationRequestOrigin) => boolean = fromMain,
): AgentConversation {
	const last = conversation.entries.at(-1);
	const request = requests.find(({ kind, origin }) => kind === 'approval' && asks(origin));
	if (request?.kind !== 'approval' || last?.kind !== 'turn') return conversation;
	const awaited = stepsAskedAbout(last, request.approval.subject).find(
		({ status }) => status === 'running',
	);
	if (awaited === undefined) return conversation;
	const at = last.items.indexOf(awaited);
	const items = last.items.flatMap((item, index) => {
		if (item === awaited) return [{ ...awaited, status: 'awaiting-approval' as const }];
		const queued = index > at && item.kind === 'tool' && item.status === 'running';
		return queued && item.subagent === null ? [] : [item];
	});
	return { ...conversation, entries: [...conversation.entries.slice(0, -1), { ...last, items }] };
}
