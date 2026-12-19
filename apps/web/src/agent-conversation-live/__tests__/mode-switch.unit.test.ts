import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AgentConversation, ConversationTurn } from '../../agent-conversation-model';
import type {
	LiveControlResult,
	LiveInterfaceMode,
	LiveInterfaceOutcome,
} from '../agent-conversation-live-contract';
import { LiveRecordFeed } from '../LiveRecordFeed';

function conversationWith(ending: ConversationTurn['ending']): AgentConversation {
	return {
		background: [],
		entries: [
			{
				continued: false,
				durationMs: null,
				ending,
				id: 'turn',
				items: [],
				kind: 'turn',
				prompt: null,
				startedAt: 1,
				unrecognized: [],
			},
		],
		id: 'conversation',
		parent: null,
		pullRequest: null,
		source: 'antigravity',
		title: null,
		truncatedStart: false,
		workspace: null,
	};
}

/** The conversation of an Agent whose screen shows `mode`, and goes round `passed` before it answers a switch. */
function opened(
	mode: LiveInterfaceMode,
	ending: ConversationTurn['ending'],
	passed: readonly LiveInterfaceMode[] = [],
	outcome: LiveInterfaceOutcome = { kind: 'confirmed' },
) {
	const feed: LiveRecordFeed = new LiveRecordFeed(
		conversationWith(ending),
		0,
		ending === 'completed' ? 'idle' : 'working',
		() => {
			for (const one of passed) shows(one);
			return Promise.resolve(outcome);
		},
		{ clearInput: false, closePage: false, commands: false, sideQuestions: false, trust: false },
	);
	const shows = (shown: LiveInterfaceMode): void =>
		feed.setInterface({
			kind: 'read',
			surface: {
				busy: ending !== 'completed',
				draft: false,
				kind: 'main',
				mode: shown,
				model: null,
				models: null,
				subagent: null,
			},
		});
	shows(mode);
	const control = () => feed.current().controls.find(({ id }) => id === 'mode');
	return {
		/** The mode the conversation's button shows. */
		current: () => control()?.current,
		/** What the lines left between turns say the mode became. */
		lines: () =>
			feed
				.current()
				.conversation.entries.flatMap((entry) =>
					entry.kind === 'separator' ? entry.settings.map(({ value }) => value) : [],
				),
		shows,
		switchTo: async (to: LiveInterfaceMode): Promise<LiveControlResult | undefined> => {
			const switching = feed.terminal?.setControl('mode', to);
			await vi.runAllTimersAsync();
			return switching;
		},
		unavailable: () =>
			control()?.options?.flatMap(({ id, unavailable }) =>
				unavailable === null ? [] : [[id, unavailable]],
			),
	};
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe('switching an Agent’s mode from its conversation', () => {
	it.each<[LiveInterfaceMode, readonly LiveInterfaceMode[]]>([
		['default', ['plan']],
		['accept-edits', ['default', 'plan']],
		['auto', []],
		['plan', []],
	])('in %s, holds back while a turn runs what the Session would refuse: %j', (mode, held) => {
		expect(opened(mode, 'unfinished').unavailable()).toEqual(
			held.map((one) => [one, 'after-turn']),
		);
		expect(opened(mode, 'completed').unavailable()).toEqual([]);
	});

	it('shows and tells the mode a switch stopped in, and leaves one line of where the mode ended up', async () => {
		const conversation = opened('default', 'completed', ['accept-edits'], {
			kind: 'refused',
			reason: 'person-typed',
		});

		await expect(conversation.switchTo('plan')).resolves.toEqual({
			freer: true,
			kind: 'stopped',
			optionId: 'accept-edits',
			reason: 'person-typed',
		});
		expect(conversation.current()).toEqual({ kind: 'option', optionId: 'accept-edits' });
		expect(conversation.lines()).toEqual(['accept-edits']);

		conversation.shows('auto');
		conversation.shows('plan');
		expect(conversation.lines()).toEqual(['plan']);
		conversation.shows('default');
		expect(conversation.lines()).toEqual([]);
	});

	it('holds the line back until the turn under way ends', async () => {
		const conversation = opened('auto', 'unfinished', ['plan']);

		await expect(conversation.switchTo('plan')).resolves.toEqual({ kind: 'done' });

		expect(conversation.current()).toEqual({ kind: 'option', optionId: 'plan' });
		expect(conversation.lines()).toEqual([]);
	});

	it('no longer offers a mode the Agent went all the way round without finding', async () => {
		const conversation = opened('default', 'completed', ['accept-edits', 'plan', 'default'], {
			kind: 'refused',
			reason: 'unsupported',
		});

		await expect(conversation.switchTo('auto')).resolves.toEqual({ kind: 'not-offered' });

		expect(conversation.unavailable()).toEqual([['auto', 'not-offered']]);
		expect(conversation.lines()).toEqual([]);
	});
});
