import type {
	AgentConversation,
	ConversationApprovalSubject,
	ConversationToolStep,
	ConversationTurn,
	PendingRequest,
} from '../agent-conversation-model';
import { withoutSpace } from './withoutSpace';

/** Whether both name one file, which the Agent writes whole on its screen and as it likes in a call. */
function sameFile(left: string, right: string): boolean {
	const [one, other] = [left, right].map((path) => path.replaceAll('\\', '/').toLowerCase());
	if (one === undefined || other === undefined) return false;
	return one.endsWith(other) || other.endsWith(one);
}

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
	return turn.items.flatMap((item) =>
		item.kind === 'tool' && item.subagent === null && asksAbout(subject, item) ? [item] : [],
	);
}

/**
 * The requests with what a tool would be called with, which the Agent's screen leaves out: the call
 * that waits in `conversation` holds it.
 */
export function withArguments(
	requests: readonly PendingRequest[],
	conversation: AgentConversation,
): readonly PendingRequest[] {
	const last = conversation.entries.at(-1);
	const awaited = (last?.kind === 'turn' ? last.items : []).find(
		(item) => item.kind === 'tool' && item.status === 'awaiting-approval',
	);
	if (awaited?.kind !== 'tool') return requests;
	const { input } = awaited;
	return requests.map((request) => {
		if (request.kind !== 'approval' || request.origin.kind !== 'main') return request;
		const { approval } = request;
		return approval.subject.kind === 'tool' && approval.input === null
			? { ...request, approval: { ...approval, input } }
			: request;
	});
}

/**
 * The conversation with the call the Agent asks the person to allow as one that waits for them, which
 * its record holds like one under way, without a result yet. The Agent asks about its calls in their
 * order, so where several do what the card in `requests` asks about, it is the first, and those it
 * made after it show once the person has dealt with it: they may wait for a question of their own.
 * A subagent keeps its card, since it goes on by itself.
 */
export function withAwaitedStep(
	conversation: AgentConversation,
	requests: readonly PendingRequest[],
): AgentConversation {
	const last = conversation.entries.at(-1);
	const request = requests.find(
		({ kind, origin }) => kind === 'approval' && origin.kind === 'main',
	);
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
