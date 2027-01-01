import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AgentConversation } from '../../agent-conversation-model';
import type {
	LiveConversationActivity,
	LiveKeptCommand,
} from '../agent-conversation-live-contract';
import type { LiveDriver } from '../LiveDriver';
import { LiveTerminal } from '../LiveTerminal';
import { record, shownMessages } from './live-record-harness';
import { CONFIRMED, inputBox } from './live-screen-harness';
import { outgoing, session, settle, waits } from './live-terminal-harness';

/** `conversation` with its last turn still open, as a record shows a turn the Agent works on. */
function stillOpen(conversation: AgentConversation): AgentConversation {
	const last = conversation.entries.at(-1);
	if (last?.kind !== 'turn') return conversation;
	return {
		...conversation,
		entries: [...conversation.entries.slice(0, -1), { ...last, ending: 'unfinished' }],
	};
}

function open(
	driver: LiveDriver,
	opened: AgentConversation,
	activity: LiveConversationActivity = 'idle',
	/** What the window kept of the conversation, and what takes that as it closes again. */
	kept: readonly LiveKeptCommand[] = [],
	keeps: (commands: readonly LiveKeptCommand[]) => void = () => undefined,
): LiveTerminal {
	const nothing = (): void => undefined;
	return new LiveTerminal(driver, opened, activity, nothing, {
		keeps,
		kept,
		pages: { commandRefused: nothing, commandSent: nothing },
		runs: false,
	});
}

/**
 * A terminal whose Agent works on a turn, with `texts` sent here to wait until it ends, and the
 * messages that wait as the conversation shows them.
 */
async function withWaiting(texts: readonly string[]) {
	const { answer, asked, back, driver } = session();
	const terminal = open(driver, record(['earlier']), 'working');
	for (const text of texts) {
		const sending = terminal.send(outgoing(text, 'after-turn'));
		await answer(CONFIRMED);
		await sending;
	}
	asked.length = 0;
	const shows = (rows: readonly string[]): void =>
		terminal.read(inputBox({ busy: true, queued: rows.map(waits) }));
	shows(texts);
	return {
		answer,
		asked,
		back,
		shows,
		terminal,
		waiting: () => terminal.queued().map(({ text }) => text),
	};
}

afterEach(() => {
	vi.useRealTimers();
});

describe('LiveTerminal', () => {
	it('shows a message once, whether its copy is recorded before or after the Agent took it', async () => {
		const { answer, driver } = session();
		const terminal = open(driver, record(['earlier']));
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
		const { answer, driver } = session();
		const terminal = open(driver, record([]));
		const sending = terminal.send(outgoing('hello'));
		await answer({ kind: 'refused', reason: 'draft-present' });
		await expect(sending).resolves.toEqual({ kind: 'refused', reason: 'draft-present' });
		expect(shownMessages(terminal.placed(record([])))).toEqual([]);
	});

	it('keeps a message the Agent did not confirm until a copy with its text is recorded', async () => {
		const { answer, driver } = session();
		const terminal = open(driver, record([]));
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
		const { answer, driver } = session();
		const terminal = open(driver, record([]));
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
		const { answer, driver } = session();
		const end = record([], true);
		const terminal = open(driver, end);
		const sending = terminal.send(outgoing('new'));
		await answer(CONFIRMED);
		await sending;
		// The rest of the record, read after its end, holds what the person said long before.
		const whole = record(['long before']);
		terminal.recorded(whole);
		expect(shownMessages(terminal.placed(whole))).toEqual(['long before', 'new']);
	});

	it('tells what went before it opened from a long record of which only the end is read at first', async () => {
		vi.useFakeTimers();
		const whole = record(['earlier', 'go on', 'typed there', 'go on', 'later']);
		const end = { ...whole, entries: whole.entries.slice(3), truncatedStart: true };
		for (const [sent, left] of [
			[['go on'], []],
			[['go on', 'go on'], []],
			[['go on', 'never got there'], ['never got there']],
		] as const) {
			let kept: readonly LiveKeptCommand[] = [];
			const keeps = (commands: readonly LiveKeptCommand[]) => {
				kept = commands;
			};
			const before = session();
			const closing = open(before.driver, record(['earlier']), 'working', [], keeps);
			for (const text of sent) {
				void closing.send(outgoing(text, 'after-turn'));
				await before.answer(CONFIRMED);
			}
			closing.dispose();
			// Closed once more before the start is read.
			open(session().driver, end, 'idle', kept, keeps).dispose();

			for (const how of ['kept', 'first']) {
				const { back, driver } = session();
				const terminal = open(driver, end, 'idle', how === 'kept' ? kept : []);
				if (how === 'first') {
					terminal.showFirst(sent.map((text) => ({ answer: null, error: null, sentAt: 1, text })));
				}
				terminal.setActivity('idle');
				await vi.advanceTimersByTimeAsync(60_000);
				expect(back()).toEqual([]);
				terminal.recorded(whole);
				await vi.advanceTimersByTimeAsync(60_000);
				expect(shownMessages(terminal.placed(whole))).toEqual(shownMessages(whole));
				expect(back()).toEqual(left);
			}
		}
	});

	it('gives back nothing whose copy comes with the start of a long record, where the Agent is gone', async () => {
		const whole = record(['long before', 'earlier', 'sent']);
		const end = { ...whole, entries: whole.entries.slice(1, 2), truncatedStart: true };
		let kept: readonly LiveKeptCommand[] = [];
		const before = session();
		const closing = open(before.driver, end, 'idle', [], (commands) => {
			kept = commands;
		});
		for (const text of ['sent', 'never got there']) {
			void closing.send(outgoing(text));
			await before.answer(CONFIRMED);
		}
		closing.dispose();

		const { back, driver } = session();
		const terminal = open(driver, end, 'ended', kept);
		terminal.recorded(whole);
		expect(shownMessages(terminal.placed(whole))).toEqual(shownMessages(whole));
		expect(back()).toEqual(['never got there']);
	});

	it('names what the person has back where the Agent is gone by the time it closed', async () => {
		const { answer, driver } = session();
		let returns: readonly string[] = [];
		const terminal = open(driver, record([]), 'idle', [], (kept) => {
			returns = kept.filter((sent) => sent.returns).map(({ text }) => text);
		});
		void terminal.send(outgoing('failed'));
		await answer(CONFIRMED);
		terminal.failed('No way through.', true);
		void terminal.send(outgoing('no word on it'));
		await answer(CONFIRMED);
		terminal.dispose();
		expect(returns).toEqual(['no word on it']);
	});

	it('queues a message for after the turn where the Agent does not take it into the turn', async () => {
		const { answer, asked, driver } = session();
		const working = record(['earlier']);
		const terminal = open(driver, working, 'working');
		const sending = terminal.send(outgoing('also this', 'into-turn'));
		await answer(CONFIRMED);
		expect(asked.at(-1)).toEqual({ kind: 'send-now' });
		await answer({ kind: 'refused', reason: 'state-changed' });
		await expect(sending).resolves.toEqual({ kind: 'queued', reason: 'state-changed' });
		expect(shownMessages(terminal.placed(working))).toEqual(['earlier']);
		expect(terminal.queued().map(({ text }) => text)).toEqual(['also this']);
	});

	it('gives a message the Agent seemed to take back once it stays idle without recording it', async () => {
		vi.useFakeTimers();
		const { answer, back, driver } = session();
		const opened = record([]);
		const terminal = open(driver, opened, 'working');
		const sending = terminal.send(outgoing('later', 'after-turn'));
		await answer(CONFIRMED);
		await sending;
		await vi.advanceTimersByTimeAsync(60_000);
		expect(terminal.queued()).toHaveLength(1);
		terminal.setActivity('idle');
		await vi.advanceTimersByTimeAsync(60_000);
		expect(terminal.queued()).toHaveLength(0);
		expect(back()).toEqual(['later']);
	});

	it('reads the open turn a message sent here started as under way until the Agent is seen working', async () => {
		const { answer, driver } = session();
		const terminal = open(driver, record(['earlier']));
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
		const { answer, driver } = session();
		const terminal = open(driver, record(['earlier']));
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
		const { answer, driver } = session();
		const terminal = open(driver, record(['earlier']), 'working');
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

	it('gives the person all that a stop takes out of the Agent’s input box and queue', async () => {
		const { answer, back, terminal, waiting } = await withWaiting(['one', 'two']);
		const stopping = terminal.stop();
		// The Agent joins the messages that waited line by line.
		await answer(CONFIRMED, ['half a thought', 'one\ntwo']);
		await expect(stopping).resolves.toEqual({ kind: 'done' });
		const given = back().join('\n');
		for (const text of ['half a thought', 'one', 'two']) expect(given).toContain(text);

		terminal.read(inputBox());
		expect(waiting()).toEqual([]);
	});

	it('takes one of several waiting messages out, and loses none of the others', async () => {
		const { answer, asked, back, shows, terminal, waiting } = await withWaiting([
			'one',
			'two',
			'three',
		]);
		const id = terminal.queued()[1]?.id ?? '';
		const removing = terminal.removeQueued(id);
		// The Agent gives up all of them at once; meanwhile the others show as they waited.
		await answer(CONFIRMED, ['one\ntwo\nthree']);
		shows([]);
		expect(waiting()).toEqual(['one', 'three']);
		expect(asked.slice(1)).toEqual([{ kind: 'send', text: 'one' }]);
		await answer(CONFIRMED);
		// One that cannot wait again comes back to the person.
		expect(asked.at(-1)).toEqual({ kind: 'send', text: 'three' });
		await answer({ kind: 'refused', reason: 'person-typed' });
		await expect(removing).resolves.toEqual({ kind: 'done' });
		shows(['one']);
		expect(waiting()).toEqual(['one']);
		expect(back()).toEqual(['three']);
	});

	it('shows none as waiting once the Agent took its queue, joined into one message, or let it go', async () => {
		vi.useFakeTimers();
		const taken = await withWaiting(['one', 'two']);
		taken.shows([]);
		const joined = record(['earlier', 'typed in the terminal\none\ntwo']);
		taken.terminal.recorded(joined);
		expect(taken.waiting()).toEqual([]);
		expect(shownMessages(taken.terminal.placed(joined))).toEqual(shownMessages(joined));

		const lost = await withWaiting(['one']);
		lost.shows([]);
		// The Agent works on all the while.
		vi.advanceTimersByTime(60_000);
		expect(lost.waiting()).toEqual([]);
	});

	it('gives back a message that stayed in the Agent’s input box instead of going', async () => {
		const { answer, back, driver } = session();
		const terminal = open(driver, record([]));
		const sending = terminal.send(outgoing('hello there'));
		await answer({ kind: 'unknown' });
		await sending;
		terminal.settle('hello  there');
		expect(back()).toEqual(['hello there']);
		expect(shownMessages(terminal.placed(record([])))).toEqual([]);
	});
});
