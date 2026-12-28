import type { AgentConversation, ConversationLink } from '../agent-conversation-model';
import type { ConversationFeed, ConversationSnapshot } from '../agent-conversation-view';
import { withAwaitedStep } from './awaited-step';

/** A subagent's conversation as it was last put together, and what it was put together from. */
interface Joined {
	readonly agentStatusLine: ConversationSnapshot['agentStatusLine'];
	/** What the Agent does once it has exited, which ends its subagents with it; null before. */
	readonly ended: ConversationSnapshot['activity'];
	readonly exitArmed: ConversationSnapshot['exitArmed'];
	readonly own: ConversationSnapshot;
	readonly pending: ConversationSnapshot['pending'];
	readonly shown: ConversationSnapshot;
}

/** Whether nothing waits by either list, or both are the same one. */
function samePending(one: Joined['pending'], other: Joined['pending']): boolean {
	return one === other || (one.length === 0 && other.length === 0);
}

/** The step of `main` that started the subagent whose conversation is `id`; null where none did. */
function startedBy(main: AgentConversation, id: string): string | null {
	for (const entry of main.entries) {
		if (entry.kind !== 'turn') continue;
		const step = entry.items.find(
			(item) => item.kind === 'tool' && item.subagent?.conversation?.id === id,
		);
		if (step !== undefined) return step.id;
	}
	return null;
}

/**
 * The feed of a subagent's conversation, `link`, with what waits for the person in the `main` one,
 * whose Agent alone asks on its screen, for its subagents too: a request shows below whichever of the
 * conversations shows, and is answered there. The call a request of the subagent's own is about
 * waits for the person in its conversation as well, whose record holds it like one under way. The
 * status line at the foot of that screen shows below either conversation too, Ctrl+C in either is that
 * Agent's, and once it has exited it has in both.
 */
export function withMainRequests(
	own: ConversationFeed,
	main: ConversationFeed,
	link: ConversationLink,
): ConversationFeed {
	const { answer, dismiss, noteGoingOn, typeControlC } = main.actions;
	let last: Joined | null = null;
	return {
		actions: {
			...own.actions,
			...(answer === undefined ? {} : { answer }),
			...(dismiss === undefined ? {} : { dismiss }),
			...(noteGoingOn === undefined ? {} : { noteGoingOn }),
			...(typeControlC === undefined ? {} : { typeControlC }),
		},
		current: () => {
			const snapshot = own.current();
			const { activity, agentStatusLine, conversation, exitArmed, pending } = main.current();
			const ended = activity?.state === 'ended' ? activity : null;
			if (
				last === null ||
				last.own !== snapshot ||
				last.agentStatusLine !== agentStatusLine ||
				last.ended !== ended ||
				last.exitArmed !== exitArmed ||
				!samePending(last.pending, pending)
			) {
				const stepId = pending.length === 0 ? null : startedBy(conversation, link.id);
				const awaited = withAwaitedStep(
					snapshot.conversation,
					pending,
					(origin) =>
						origin.kind === 'subagent' && (origin.stepId === null || origin.stepId === stepId),
				);
				const asked =
					pending.length === 0 ? snapshot : { ...snapshot, conversation: awaited, pending };
				const told =
					(agentStatusLine ?? null) === null && exitArmed !== true
						? asked
						: { ...asked, agentStatusLine, exitArmed };
				const shown = ended === null ? told : { ...told, activity: ended };
				last = { agentStatusLine, ended, exitArmed, own: snapshot, pending, shown };
			}
			return last.shown;
		},
		now: own.now,
		subscribe: (listener) => {
			const stopOwn = own.subscribe(listener);
			const stopMain = main.subscribe(listener);
			return () => {
				stopOwn();
				stopMain();
			};
		},
	};
}
