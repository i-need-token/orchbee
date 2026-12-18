import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
	AgentConversation,
	ConversationTurn,
	ConversationUserMessage,
} from '../../agent-conversation-model';
import type { ConversationOutgoingMessage } from '../../agent-conversation-view';
import type {
	LiveConversationActivity,
	LiveInterfaceIntent,
	LiveInterfaceOutcome,
} from '../agent-conversation-live-contract';
import { LiveTerminal } from '../LiveTerminal';

function userMessage(id: string, text: string): ConversationUserMessage {
	return {
		files: [],
		id,
		images: [],
		kind: 'user-message',
		output: null,
		parts: [],
		sending: null,
		text: { kind: 'inline', text },
		time: null,
		via: 'typed',
	};
}

function turn(id: string, text: string): ConversationTurn {
	return {
		continued: false,
		durationMs: null,
		ending: 'completed',
		id: `t${id}`,
		items: [],
		kind: 'turn',
		prompt: userMessage(id, text),
		startedAt: null,
		unrecognized: [],
	};
}

/** A record whose turns each start with one of `texts`, ids by position, as a record's lines are. */
function record(texts: readonly string[], truncatedStart = false): AgentConversation {
	return {
		background: [],
		entries: texts.map((text, index) => turn(String(index), text)),
		id: 'conversation',
		parent: null,
		pullRequest: null,
		source: 'antigravity',
		title: null,
		truncatedStart,
		workspace: null,
	};
}

/** `conversation` with its last turn still open, as a record shows a turn the Agent works on. */
function stillOpen(conversation: AgentConversation): AgentConversation {
	const last = conversation.entries.at(-1);
	if (last?.kind !== 'turn') return conversation;
	return {
		...conversation,
		entries: [...conversation.entries.slice(0, -1), { ...last, ending: 'unfinished' }],
	};
}

/** The person's messages the conversation shows, in order, those not confirmed yet marked. */
function shownMessages(conversation: AgentConversation): string[] {
	const shown: string[] = [];
	for (const entry of conversation.entries) {
		if (entry.kind !== 'turn') continue;
		for (const item of [entry.prompt, ...entry.items]) {
			if (item?.kind !== 'user-message' || item.text.kind !== 'inline') continue;
			shown.push(item.sending === null ? item.text.text : `${item.text.text} (sending)`);
		}
	}
	return shown;
}

function outgoing(
	text: string,
	mode: ConversationOutgoingMessage['mode'] = null,
): ConversationOutgoingMessage {
	return { attachments: [], localId: `local-${text}`, mode, text };
}

/** Lets the terminal go on from what it was answered before the test looks again. */
async function settle(): Promise<void> {
	for (let tick = 0; tick < 10; tick += 1) await Promise.resolve();
}

/** A Session that answers each intent when the test says. */
function session(): {
	readonly act: (intent: LiveInterfaceIntent) => Promise<LiveInterfaceOutcome>;
	readonly asked: LiveInterfaceIntent[];
	readonly answer: (outcome: LiveInterfaceOutcome) => Promise<void>;
} {
	const asked: LiveInterfaceIntent[] = [];
	const waiting: ((outcome: LiveInterfaceOutcome) => void)[] = [];
	return {
		act: (intent) => {
			asked.push(intent);
			return new Promise((resolve) => waiting.push(resolve));
		},
		answer: async (outcome) => {
			waiting.shift()?.(outcome);
			await settle();
		},
		asked,
	};
}

function open(
	act: (intent: LiveInterfaceIntent) => Promise<LiveInterfaceOutcome>,
	opened: AgentConversation,
	activity: LiveConversationActivity = 'idle',
): LiveTerminal {
	return new LiveTerminal(act, opened, activity, () => undefined, false);
}

const CONFIRMED: LiveInterfaceOutcome = { kind: 'confirmed' };

afterEach(() => {
	vi.useRealTimers();
});

describe('LiveTerminal', () => {
	it('shows a message once, whether its copy is recorded before or after the Agent took it', async () => {
		const { act, answer } = session();
		const terminal = open(act, record(['earlier']));
		const sending = terminal.send(outgoing('hello  there'));
		expect(shownMessages(terminal.placed(record(['earlier'])))).toEqual([
			'earlier',
			'hello  there (sending)',
		]);
		const copied = record(['earlier', 'hello there']);
		terminal.recorded(copied);
		expect(shownMessages(terminal.placed(copied))).toEqual(['earlier', 'hello there']);
		await answer(CONFIRMED);
		await expect(sending).resolves.toEqual({ kind: 'done' });
		expect(shownMessages(terminal.placed(copied))).toEqual(['earlier', 'hello there']);
	});

	it('takes a refused message out of the conversation and says why', async () => {
		const { act, answer } = session();
		const terminal = open(act, record([]));
		const sending = terminal.send(outgoing('hello'));
		await answer({ kind: 'refused', reason: 'draft-present' });
		await expect(sending).resolves.toEqual({ kind: 'refused', reason: 'draft-present' });
		expect(shownMessages(terminal.placed(record([])))).toEqual([]);
	});

	it('keeps a message the Agent did not confirm until a copy with its text is recorded', async () => {
		const { act, answer } = session();
		const terminal = open(act, record([]));
		const sending = terminal.send(outgoing('hello'));
		await answer({ kind: 'unknown' });
		await expect(sending).resolves.toEqual({ kind: 'done' });
		const typedInTerminal = record(['something else']);
		terminal.recorded(typedInTerminal);
		expect(shownMessages(terminal.placed(typedInTerminal))).toEqual([
			'something else',
			'hello (sending)',
		]);
		const copied = record(['something else', 'hello']);
		terminal.recorded(copied);
		expect(shownMessages(terminal.placed(copied))).toEqual(['something else', 'hello']);
	});

	it('takes the next recorded message as the copy of one the Agent took, though it reads otherwise', async () => {
		const { act, answer } = session();
		const terminal = open(act, record([]));
		const first = terminal.send(outgoing('a <b>'));
		await answer(CONFIRMED);
		await first;
		const rewritten = record(['a &lt;b&gt;']);
		terminal.recorded(rewritten);
		expect(shownMessages(terminal.placed(rewritten))).toEqual(['a &lt;b&gt;']);
		// A copy recorded before the Agent's screen showed the message taken counts once it does.
		const second = terminal.send(outgoing('c'));
		const early = record(['a &lt;b&gt;', 'C!']);
		terminal.recorded(early);
		await answer(CONFIRMED);
		await second;
		expect(shownMessages(terminal.placed(early))).toEqual(['a &lt;b&gt;', 'C!']);
	});

	it('never takes a message recorded before the conversation opened as a copy', async () => {
		const { act, answer } = session();
		const end = record([], true);
		const terminal = open(act, end);
		const sending = terminal.send(outgoing('new'));
		await answer(CONFIRMED);
		await sending;
		// The rest of the record, read after its end, holds what the person said long before.
		const whole = record(['long before']);
		terminal.recorded(whole);
		expect(shownMessages(terminal.placed(whole))).toEqual(['long before', 'new']);
	});

	it('queues a message for after the turn where the Agent does not take it into the turn', async () => {
		const { act, answer, asked } = session();
		const working = record(['earlier']);
		const terminal = open(act, working, 'working');
		const sending = terminal.send(outgoing('also this', 'into-turn'));
		await answer(CONFIRMED);
		expect(asked.at(-1)).toEqual({ kind: 'send-now', text: 'also this' });
		await answer({ kind: 'refused', reason: 'state-changed' });
		await expect(sending).resolves.toEqual({ kind: 'queued', reason: 'state-changed' });
		expect(shownMessages(terminal.placed(working))).toEqual(['earlier']);
		expect(terminal.queued().map(({ text }) => text)).toEqual(['also this']);
	});

	it('lets a message the Agent took go once it stays idle without recording it', async () => {
		vi.useFakeTimers();
		const { act, answer } = session();
		const opened = record([]);
		const terminal = open(act, opened, 'working');
		const sending = terminal.send(outgoing('later', 'after-turn'));
		await answer(CONFIRMED);
		await sending;
		await vi.advanceTimersByTimeAsync(60_000);
		expect(terminal.queued()).toHaveLength(1);
		terminal.setActivity('idle');
		await vi.advanceTimersByTimeAsync(60_000);
		expect(terminal.queued()).toHaveLength(0);
	});

	it('reads the open turn a message sent here started as under way until the Agent is seen working', async () => {
		const { act, answer } = session();
		const terminal = open(act, record(['earlier']));
		const typedInTerminal = stillOpen(record(['earlier', 'typed there']));
		terminal.recorded(typedInTerminal);
		expect(terminal.startedTurn(typedInTerminal)).toBe(false);
		const sending = terminal.send(outgoing('next'));
		const started = stillOpen(record(['earlier', 'typed there', 'next']));
		terminal.recorded(started);
		await answer(CONFIRMED);
		await sending;
		expect(terminal.startedTurn(started)).toBe(true);
		expect(terminal.startedTurn(record(['earlier', 'typed there', 'next']))).toBe(false);
		terminal.setActivity('working');
		expect(terminal.startedTurn(started)).toBe(false);
	});

	it('takes a compaction out again, and says so, where the Agent takes the command and does nothing', async () => {
		vi.useFakeTimers();
		const { act, answer } = session();
		const terminal = open(act, record(['earlier']));
		const compacting = terminal.compact();
		expect(shownMessages(terminal.placed(record(['earlier'])))).toEqual([
			'earlier',
			'/compact (sending)',
		]);
		await answer(CONFIRMED);
		await vi.advanceTimersByTimeAsync(60_000);
		await expect(compacting).resolves.toEqual({ kind: 'not-started' });
		expect(shownMessages(terminal.placed(record(['earlier'])))).toEqual(['earlier']);
	});

	it('answers a stop whose effect did not show once the Agent no longer works', async () => {
		const { act, answer } = session();
		const terminal = open(act, record(['earlier']), 'working');
		let stopped: unknown = null;
		void terminal.stop().then((result) => {
			stopped = result;
		});
		await answer({ kind: 'unknown' });
		expect(stopped).toBeNull();
		terminal.setActivity('idle');
		await settle();
		expect(stopped).toEqual({ kind: 'done' });
	});
});
