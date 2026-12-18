import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';
import { describe, expect, it, vi } from 'vitest';

import type {
	AgentConversationLiveModule,
	LiveConversation,
	LiveConversationFeed,
} from '../../../agent-conversation-live';
import type {
	WorkbenchAgentConversations,
	WorkbenchAgentConversationState,
} from '../../types/workbench-agent-conversations';
import { WorkbenchConversationSessions } from '../WorkbenchConversationSessions';

/** Whether the person is on the way to another conversation from the one that shows. */
const person = vi.hoisted(() => ({ leaving: false }));

vi.mock('../../../agent-conversation-live', () => ({
	loadAgentConversationLive: (): Promise<
		Pick<AgentConversationLiveModule, 'openLiveConversation'>
	> =>
		Promise.resolve({
			openLiveConversation: (): LiveConversation => {
				const reading = { feed: {} as LiveConversationFeed, kind: 'shown' } as const;
				return {
					dispose: () => undefined,
					getSnapshot: () => reading,
					leaving: () => person.leaving,
					noteHandledInTerminal: () => undefined,
					readContent: () => Promise.resolve({ kind: 'unreadable' }),
					setActivity: () => undefined,
					setInterface: () => undefined,
					subscribe: () => () => undefined,
					update: () => undefined,
				};
			},
		}),
}));

const TERMINAL = 'terminal' as TerminalPresentationId;
const EMPTY: WorkbenchAgentConversationState = { kind: 'absent', reason: 'not-started' };

function located(conversationId: string): WorkbenchAgentConversationState {
	return {
		conversationId,
		kind: 'located',
		provider: 'antigravity',
		record: null,
		unreadable: false,
	};
}

/** A terminal whose Agent is in the conversation `goTo` names last, and the Panel that shows it. */
async function shownIn(start: WorkbenchAgentConversationState) {
	let state = start;
	let changed = (): void => undefined;
	const conversations: WorkbenchAgentConversations = {
		follow: () => ({
			close: () => undefined,
			getSnapshot: () => state,
			subscribe: (listener) => {
				changed = listener;
				return () => undefined;
			},
		}),
	};
	const sessions = new WorkbenchConversationSessions(
		conversations,
		() => Promise.resolve({ kind: 'confirmed' }),
		undefined,
	);
	const hold = () =>
		sessions.hold(TERMINAL, { activity: 'idle', provider: 'antigravity', workspace: null });
	let held = hold();
	await vi.waitFor(() => {
		if (held.getSnapshot().kind !== 'shown') throw new Error('The conversation does not show yet.');
	});
	const shown = () => {
		const snapshot = held.getSnapshot();
		if (snapshot.kind !== 'shown') throw new Error(`The conversation is ${snapshot.kind}.`);
		return snapshot;
	};
	return {
		goTo: (next: WorkbenchAgentConversationState, how: 'from here' | 'in the terminal') => {
			person.leaving = how === 'from here';
			state = next;
			changed();
			person.leaving = false;
		},
		/** What the person typed on the page the terminal's Agent started from. */
		handDraft: (text: string) => sessions.handDraft(TERMINAL, text),
		/** What a view that takes the conversation over shows first. */
		peek: () => sessions.peek(TERMINAL),
		/** The Panel no longer shows the conversation. */
		release: () => held.release(),
		/** The Panel shows the terminal for a while, and then the conversation again. */
		reopen: async () => {
			held.release();
			await Promise.resolve();
			held = hold();
		},
		shown,
		/** Another view takes the conversation over from the Panel's in the same moment. */
		takeOver: () => {
			held.release();
			held = hold();
		},
	};
}

describe('what the person typed in a conversation and has not sent', () => {
	it('goes along where they go to another conversation, with what their input box writes as it leaves', async () => {
		const { goTo, reopen, shown } = await shownIn(located('first'));
		const { draft } = shown();
		draft.write('half a');

		goTo(EMPTY, 'from here');
		// The view of the first conversation goes after its place is taken, and writes its last words then.
		draft.write('half a thought');
		expect(shown().draft.read()).toBe('half a thought');
		await reopen();
		expect(shown().draft.read()).toBe('half a thought');

		goTo(located('first'), 'from here');
		expect(shown().draft.read()).toBe('half a thought');
		goTo(EMPTY, 'in the terminal');
		expect(shown().draft.read()).toBe('');
	});

	it('stays with its conversation where the Agent went from its terminal, and joins what it comes to', async () => {
		const { goTo, shown } = await shownIn(located('first'));
		shown().draft.write('for the first');
		goTo(located('second'), 'in the terminal');
		expect(shown().draft.read()).toBe('');
		shown().draft.write('for the second');

		goTo(located('first'), 'from here');

		expect(shown().draft.read()).toBe('for the first\n\nfor the second');
		goTo(located('second'), 'in the terminal');
		expect(shown().draft.read()).toBe('');
	});

	it('goes on in the conversation its first message starts, then with what they typed as it started', async () => {
		const { goTo, handDraft, shown } = await shownIn(EMPTY);
		const { conversation, draft } = shown();
		goTo(located('first'), 'in the terminal');
		expect(shown().conversation).toBe(conversation);
		draft.write('and then');
		goTo(located('second'), 'in the terminal');
		goTo(located('first'), 'in the terminal');
		expect(shown().draft.read()).toBe('and then');
		// What they typed on the page the Agent started from goes after it, for the box that shows next.
		handDraft('and the tax line');
		expect(shown().draft.read()).toBe('and then\n\nand the tax line');
	});
});

describe('the conversation before an empty one', () => {
	it('is the last one seen in the terminal, also after the Panel showed the terminal for a while', async () => {
		const { goTo, reopen, shown } = await shownIn(located('first'));
		expect(shown().previous).toBeNull();
		goTo(EMPTY, 'in the terminal');
		expect(shown().previous).toBe('first');
		await reopen();
		expect(shown().previous).toBe('first');
		goTo(located('second'), 'in the terminal');
		expect(shown().previous).toBeNull();
	});
});

describe('a conversation one view takes over from another', () => {
	it('goes on as it stands where the other lets it go in the same moment, and ends with the last view', async () => {
		const { peek, release, shown, takeOver } = await shownIn(EMPTY);
		const before = shown();
		expect(peek()).toBe(before);
		takeOver();
		await Promise.resolve();
		expect(shown()).toBe(before);

		release();
		await Promise.resolve();
		expect(peek()).toBeNull();
	});
});
