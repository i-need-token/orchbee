import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { LiveTerminalActions } from '../agent-conversation-live-contract';
import type { LiveInterfaceOutcome } from '../live-interface-contract';
import { LiveRecordFeed } from '../LiveRecordFeed';
import { CONFIRMED, inputBox, reply } from './live-screen-harness';
import { ownRecord } from './subagent-record-harness';

/** The conversation of an Agent that takes a moment over each intent and then answers `outcome`. */
function opened(outcome: LiveInterfaceOutcome = CONFIRMED) {
	const feed = new LiveRecordFeed(ownRecord('completed'), 0, 'idle', {
		act: async () => {
			await new Promise((resolve) => setTimeout(resolve, 50));
			return reply(outcome);
		},
		handBack: () => undefined,
		inAgentBox: null,
		endings: [],
		noteEnding: () => undefined,
		noteRewind: () => undefined,
		noteTurnEnd: () => undefined,
		rewinds: [],
		takes: { commands: false, trust: false },
		turnEnds: new Map(),
	});
	feed.setInterface(inputBox());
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
	it('ends where the person writes on in this one', async () => {
		const { feed, soon } = opened();
		await soon((actions) => actions.resume('earlier'));
		expect(feed.leaving()).toBe(true);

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
