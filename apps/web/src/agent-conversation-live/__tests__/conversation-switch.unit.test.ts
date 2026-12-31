import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { LiveKeptCommand, LiveTerminalActions } from '../agent-conversation-live-contract';
import type { LiveInterfaceOutcome } from '../live-interface-contract';
import { LiveRecordFeed } from '../LiveRecordFeed';
import { CONFIRMED, inputBox, reply } from './live-screen-harness';
import { waits } from './live-terminal-harness';
import { ownRecord } from './subagent-record-harness';
import { NOTHING_REMEMBERED } from '../nothing-remembered';

/** The conversation of an Agent that takes a moment over each intent and then answers `outcome`. */
function opened(outcome: LiveInterfaceOutcome = CONFIRMED) {
	let kept: readonly LiveKeptCommand[] = [];
	const feed = new LiveRecordFeed(ownRecord('completed'), 0, 'idle', {
		...NOTHING_REMEMBERED,
		act: async () => {
			await new Promise((resolve) => setTimeout(resolve, 50));
			return reply(outcome);
		},
		noteCommands: (commands) => {
			kept = commands;
		},
		takes: { commands: true, controlC: false, trust: false },
	});
	feed.setInterface(inputBox());
	const { terminal } = feed;
	if (terminal === null) throw new Error('The feed acts on the Agent’s screen.');
	return {
		feed,
		/** What the window keeps of what was sent as the conversation closed, for when it shows again. */
		kept: () => kept.map(({ text }) => text),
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

	it('shows no more in the one that a typed command left, unlike what the Agent began on', async () => {
		const { feed, kept, soon } = opened();
		const send = (text: string) =>
			soon((actions) => actions.send({ attachments: [], localId: text, mode: null, text }));
		await send('/tidy');
		feed.setInterface(inputBox({ busy: true }));
		feed.setInterface(inputBox());
		await send('/clear');
		await vi.advanceTimersByTimeAsync(1_000);
		feed.dispose();
		expect(kept()).toEqual(['/tidy']);
	});

	it('keeps a command that still waits for the turn to end, and not one that left the queue for another conversation', async () => {
		for (const [left, keeps] of [
			[false, ['/tidy']],
			[true, []],
		] as const) {
			const { feed, kept, soon } = opened();
			feed.setInterface(inputBox({ busy: true }));
			await soon((actions) =>
				actions.send({ attachments: [], localId: 'tidy', mode: 'after-turn', text: '/tidy' }),
			);
			feed.setInterface(inputBox({ busy: true, queued: [waits('/tidy')] }));
			if (left) {
				feed.setInterface(inputBox({ queued: [waits('/tidy')] }));
				feed.setInterface(inputBox());
			}
			feed.dispose();
			expect(kept()).toEqual(keeps);
		}
	});
});
