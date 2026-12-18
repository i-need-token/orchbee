import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
	LiveInterfaceIntent,
	LiveInterfaceOutcome,
	LiveInterfaceReading,
	LiveTerminalActions,
} from '../agent-conversation-live-contract';
import { LiveRecordFeed } from '../LiveRecordFeed';
import { ownRecord } from './subagent-record-harness';

const IDLE: LiveInterfaceReading = {
	kind: 'read',
	surface: { busy: false, kind: 'main', mode: null, model: null, models: null, subagent: null },
};

/** The conversation of an Agent that takes a moment over each intent and then answers `outcome`. */
function opened(outcome: LiveInterfaceOutcome = { kind: 'confirmed' }) {
	const feed: LiveRecordFeed = new LiveRecordFeed(
		ownRecord('completed'),
		0,
		'idle',
		async ({ kind }: LiveInterfaceIntent) => {
			await new Promise((resolve) => setTimeout(resolve, 50));
			if (kind === 'open-conversations') feed.setInterface({ kind: 'unknown' });
			return outcome;
		},
		{ commands: false, trust: false },
	);
	feed.setInterface(IDLE);
	const { terminal } = feed;
	if (terminal === null) throw new Error('The feed acts on the Agent’s screen.');
	return {
		feed,
		/** What the person does, over as soon as the Agent answers, well before another conversation shows. */
		soon: async <Result>(
			act: (actions: LiveTerminalActions) => Promise<Result>,
		): Promise<Promise<Result>[]> => {
			const acting = act(terminal);
			await vi.advanceTimersByTimeAsync(100);
			return [acting];
		},
	};
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe('the way from one conversation to another', () => {
	it('leads through the Agent’s list in its terminal, until the person picked one or left it', async () => {
		const { feed, soon } = opened();
		const [opening] = await soon((actions) => actions.openConversations());
		await expect(opening).resolves.toEqual({ kind: 'done' });
		expect(feed.askedIn()).toBe('list');
		expect(feed.leaving()).toBe(true);

		// The list closed, and whether another conversation comes of it shows only a moment later.
		feed.setInterface(IDLE);
		expect(feed.askedIn()).toBe('nowhere');
		expect(feed.leaving()).toBe(true);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(feed.leaving()).toBe(false);
	});

	it('ends where the person writes on in this one', async () => {
		const { feed, soon } = opened();
		await soon((actions) => actions.openConversations());
		feed.setInterface(IDLE);

		await soon((actions) =>
			actions.send({ attachments: [], localId: 'one', mode: null, text: 'Go on' }),
		);

		expect(feed.leaving()).toBe(false);
	});

	it('is over once the window hears of the other conversation, or the Agent refuses to go', async () => {
		const going = opened();
		const [gone] = await going.soon((actions) => actions.resume('earlier'));
		expect(going.feed.leaving()).toBe(true);
		going.feed.dispose();
		await expect(gone).resolves.toEqual({ kind: 'done' });

		const refusal: LiveInterfaceOutcome = { kind: 'refused', reason: 'turn-running' };
		const staying = opened(refusal);
		const [stayed] = await staying.soon((actions) => actions.newConversation());
		await expect(stayed).resolves.toEqual(refusal);
		expect(staying.feed.leaving()).toBe(false);
	});
});
