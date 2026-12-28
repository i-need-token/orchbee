import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ConversationSendMode } from '../../agent-conversation-model';
import type { LiveSendResult } from '../agent-conversation-live-contract';
import type { LiveInterfaceAct, LiveInterfaceReply } from '../live-interface-contract';
import { LiveRecordFeed } from '../LiveRecordFeed';
import { NOTHING_REMEMBERED } from '../nothing-remembered';
import { record } from './live-record-harness';
import { confirmation, CONFIRMED, inputBox, pageTitled, reply } from './live-screen-harness';

const GONE: LiveSendResult = { kind: 'refused', reason: 'agent-gone' };

/** The conversation of an Agent that starts again in its terminal, whose intents the test answers. */
function returning() {
	const waiting: ((reply: LiveInterfaceReply) => void)[] = [];
	const act = vi.fn<LiveInterfaceAct>(() => new Promise((resolve) => waiting.push(resolve)));
	/** What came back for the conversation's own draft once it no longer showed. */
	const draft: string[] = [];
	/** What became of the messages, in the order that was told. */
	const settled: (readonly [text: string, result: LiveSendResult])[] = [];
	const feed = new LiveRecordFeed(record(['Before']), 0, 'opening', {
		...NOTHING_REMEMBERED,
		act,
		handBack: (text) => draft.push(text),
		takes: { commands: true, controlC: false, trust: false },
	});
	const { terminal } = feed;
	if (terminal === null) throw new Error('The feed acts on the Agent’s screen.');
	return {
		answer: async (answered: LiveInterfaceReply) => {
			waiting.shift()?.(answered);
			await vi.advanceTimersByTimeAsync(0);
		},
		/** The Agent runs again, and its screen shows `reading`. */
		comesBack: async (reading = inputBox()) => {
			feed.setInterface(reading);
			feed.setActivity('idle');
			await vi.advanceTimersByTimeAsync(0);
		},
		draft,
		feed,
		/** The texts given to the Agent, in their order. */
		given: () =>
			act.mock.calls.flatMap(([intent]) => (intent.kind === 'send' ? [intent.text] : [])),
		send: async (text: string, mode: ConversationSendMode | null = null) => {
			void terminal
				.send({ attachments: [], localId: text, mode, text })
				.then((result) => settled.push([text, result]));
			await vi.advanceTimersByTimeAsync(0);
		},
		settled,
		/** The person's messages as the conversation shows them, then those in its queue. */
		shows: () => {
			const { conversation, queue } = feed.current();
			return {
				messages: conversation.entries.flatMap((entry) =>
					entry.kind === 'turn' && entry.prompt?.text.kind === 'inline'
						? [entry.prompt.text.text]
						: [],
				),
				queue: queue.map(({ text }) => text),
			};
		},
		terminal,
	};
}

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

describe('what the person sends while the Agent starts again', () => {
	it('shows at once, and goes to the Agent in its order once that takes a message', async () => {
		const { answer, comesBack, feed, given, send, settled, shows } = returning();
		await send('First');
		await send('Second', 'after-turn');
		expect(shows()).toEqual({ messages: ['Before', 'First'], queue: ['Second'] });
		expect(feed.current().awaited).toBe('starting');
		expect(given()).toEqual([]);

		await comesBack();
		expect(given()).toEqual(['First']);
		expect(shows()).toEqual({ messages: ['Before', 'First'], queue: ['Second'] });
		await answer(reply(CONFIRMED));
		expect(given()).toEqual(['First', 'Second']);
		await answer(reply(CONFIRMED));
		expect(settled.map(([text, { kind }]) => [text, kind])).toEqual([
			['First', 'done'],
			['Second', 'done'],
		]);
		expect(feed.sending()).toBeNull();
	});

	it('waits on while the Agent asks the person something first', async () => {
		const { comesBack, feed, given, send } = returning();
		await send('First');
		await comesBack(confirmation('npm test'));
		expect(feed.current().awaited).toBe('asking');
		expect(given()).toEqual([]);

		await comesBack();
		expect(feed.current().awaited).toBeNull();
		expect(given()).toEqual(['First']);
	});

	it('waits too where the Agent only says that it signs in, with nothing for the person to do', async () => {
		const { comesBack, feed, given, send } = returning();
		await comesBack(pageTitled('Signing in...', { closable: false }));
		await send('First');
		expect(feed.current().awaited).toBe('starting');
		expect(given()).toEqual([]);

		await comesBack();
		expect(given()).toEqual(['First']);
	});

	it('comes back whole where the Agent does not, the last first as each goes before what is there', async () => {
		const { feed, given, send, settled, shows } = returning();
		await send('First');
		await send('Second', 'after-turn');
		feed.setActivity('ended');
		await vi.advanceTimersByTimeAsync(0);
		expect(settled).toEqual([
			['Second', GONE],
			['First', GONE],
		]);
		expect(shows()).toEqual({ messages: ['Before'], queue: [] });
		expect(given()).toEqual([]);
	});

	it('comes back from the one on that the Agent does not take', async () => {
		const { answer, comesBack, given, send, settled } = returning();
		await send('First');
		await send('Second', 'after-turn');
		await comesBack();
		await answer(reply({ kind: 'refused', reason: 'busy' }));
		expect(settled.map(([text, { kind }]) => [text, kind])).toEqual([
			['Second', 'refused'],
			['First', 'refused'],
		]);
		expect(given()).toEqual(['First']);
	});

	it('goes into the input box again where the person takes it back or stops the wait', async () => {
		const { feed, send, shows, terminal } = returning();
		await send('First');
		await send('Second', 'after-turn');
		await send('Third', 'after-turn');
		await terminal.removeQueued('Second');
		expect(shows()).toEqual({ messages: ['Before', 'First'], queue: ['Third'] });

		await terminal.stop();
		expect(shows()).toEqual({ messages: ['Before'], queue: [] });
		expect(feed.current().handedBack?.map(({ text }) => text)).toEqual(['First\n\nThird']);
	});

	it('is the draft of the conversation again where that ends before it went', async () => {
		const { draft, feed, send } = returning();
		await send('First');
		await send('Second', 'after-turn');
		feed.dispose();
		expect(draft).toEqual(['First\n\nSecond']);
	});
});
