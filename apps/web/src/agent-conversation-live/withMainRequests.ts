import type { ConversationFeed, ConversationSnapshot } from '../agent-conversation-view';

/** A subagent's conversation as it was last put together, and what it was put together from. */
interface Joined {
	readonly own: ConversationSnapshot;
	readonly pending: ConversationSnapshot['pending'];
	readonly shown: ConversationSnapshot;
}

/** Whether nothing waits by either list, or both are the same one. */
function samePending(one: Joined['pending'], other: Joined['pending']): boolean {
	return one === other || (one.length === 0 && other.length === 0);
}

/**
 * The feed of a subagent's conversation with what waits for the person in the `main` one, whose Agent
 * alone asks on its screen, for its subagents too: a request shows below whichever of the
 * conversations shows, and is answered there.
 */
export function withMainRequests(own: ConversationFeed, main: ConversationFeed): ConversationFeed {
	const { answer, dismiss } = main.actions;
	let last: Joined | null = null;
	return {
		actions: {
			...own.actions,
			...(answer === undefined ? {} : { answer }),
			...(dismiss === undefined ? {} : { dismiss }),
		},
		current: () => {
			const snapshot = own.current();
			const { pending } = main.current();
			if (last === null || last.own !== snapshot || !samePending(last.pending, pending)) {
				const shown = pending.length === 0 ? snapshot : { ...snapshot, pending };
				last = { own: snapshot, pending, shown };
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
