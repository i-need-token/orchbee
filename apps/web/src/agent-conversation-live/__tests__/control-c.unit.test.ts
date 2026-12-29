import { describe, expect, it, vi } from 'vitest';

import type {
	LiveInterfaceAct,
	LiveInterfaceReading,
	LiveInterfaceReply,
} from '../live-interface-contract';
import { LiveRecordFeed } from '../LiveRecordFeed';
import { NOTHING_REMEMBERED } from '../nothing-remembered';
import { record } from './live-record-harness';
import { CONFIRMED, inputBox, reply } from './live-screen-harness';

const DONE = reply(CONFIRMED);
const BUSY = reply({ kind: 'refused', reason: 'busy' });

/** The Agent's input box while the next Ctrl+C ends the Agent. */
function armed(): LiveInterfaceReading {
	const reading = inputBox();
	return reading.kind === 'read' ? { ...reading, exitArmed: true } : reading;
}

/** The conversation of an Agent at rest, whose intents the test answers one by one. */
function atRest(reads: { readonly screen: boolean } = { screen: true }) {
	const waiting: ((reply: LiveInterfaceReply) => void)[] = [];
	const act = vi.fn<LiveInterfaceAct>(() => new Promise((resolve) => waiting.push(resolve)));
	const showTerminal = vi.fn<() => void>();
	const feed = new LiveRecordFeed(record(['Before']), 0, 'idle', {
		...NOTHING_REMEMBERED,
		act: reads.screen ? act : null,
		showTerminal,
		takes: { commands: true, controlC: true, trust: false },
		typeControlC: act,
	});
	const { noteGoingOn, typeControlC } = feed.actions;
	if (noteGoingOn === undefined || typeControlC === undefined) {
		throw new Error('The feed takes the person’s Ctrl+C.');
	}
	return {
		answer: async (...replies: readonly LiveInterfaceReply[]) => {
			for (const answered of replies) {
				const next = waiting.shift();
				if (next === undefined) throw new Error('Nothing waits for an answer.');
				next(answered);
				// The next request goes out once this one is done.
				await new Promise((resolve) => setTimeout(resolve, 0));
			}
		},
		/** What the Session heard, in its order. */
		asked: () =>
			act.mock.calls.map(([intent]) => {
				if (intent.kind !== 'control-c') return intent.kind;
				return intent.again ? 'again' : 'first';
			}),
		/** The menu of the Agent's models closes, and its own list with it. */
		closeModels: () => feed.terminal?.closeControl('model'),
		exit: () => feed.setActivity('ended'),
		/** The person types a letter in the conversation, or presses something there. */
		goOn: noteGoingOn,
		press: typeControlC,
		read: (reading: LiveInterfaceReading) => feed.setInterface(reading),
		/** Whether the conversation says that the next one ends the Agent. */
		says: () => feed.current().exitArmed === true,
		showTerminal,
	};
}

describe('the person’s Ctrl+C in a conversation', () => {
	it('tells one right after the last from one after anything else, in the order they came', async () => {
		const { answer, asked, goOn, press } = atRest();
		void press();
		void press();
		goOn();
		goOn();
		void press();
		goOn();
		void press();
		// Each waits for the one before, as the Session holds none back for another.
		expect(asked()).toEqual(['first']);
		await answer(DONE, DONE, DONE, DONE, DONE);
		expect(asked()).toEqual(['first', 'again', 'disarm-exit', 'first', 'disarm-exit', 'first']);
	});

	it('says that the next one ends the Agent until the person goes on', async () => {
		const { answer, asked, goOn, press, read, says } = atRest();
		void press();
		await answer(DONE);
		expect(says()).toBe(false);
		read(armed());
		expect(says()).toBe(true);

		goOn();
		expect(says()).toBe(false);
		// The Agent's screen says so until that was taken back.
		read(armed());
		await answer(DONE);
		expect(says()).toBe(false);
		read(inputBox());
		// One pressed elsewhere ends the Agent with the next one here, too, as the line says.
		read(armed());
		expect(says()).toBe(true);
		void press();
		expect(asked()).toEqual(['first', 'disarm-exit', 'again']);
	});

	it('says nothing where the person went on before the Agent did', async () => {
		const { answer, goOn, press, read, says } = atRest();
		void press();
		goOn();
		read(inputBox());
		read(armed());
		expect(says()).toBe(false);
		await answer(DONE, DONE);
		read(inputBox());
		void press();
		await answer(DONE);
		read(armed());
		expect(says()).toBe(true);
	});

	it('goes in after the key that closes the Agent’s list of models, which would take it back', async () => {
		const { answer, asked, closeModels, press, read } = atRest();
		const choices = [{ current: true, description: null, label: 'Small', marked: true }];
		const models = { choices, effort: null, efforts: [], more: false, writesSettings: true };
		read(inputBox({ model: 'Small', models }));
		void closeModels();
		void press();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(asked()).toEqual(['close-models']);
		await answer(DONE);
		expect(asked()).toEqual(['close-models', 'first']);
	});

	it('counts as none where it did not go in, or once the Agent has exited', async () => {
		const { answer, asked, press, read } = atRest();
		const refused = press();
		await answer(BUSY);
		expect(await refused).toEqual({ kind: 'failed', reason: null });
		void press();
		await answer(DONE);
		read({ kind: 'none' });
		read(inputBox());
		void press();
		expect(asked()).toEqual(['first', 'first', 'first']);
	});

	it('shows the terminal once the Agent has exited', async () => {
		const { asked, exit, press, showTerminal } = atRest();
		exit();
		expect(await press()).toEqual({ kind: 'done' });
		expect(showTerminal).toHaveBeenCalledOnce();
		expect(asked()).toEqual([]);
	});

	it('has nothing to take back at an Agent whose screen nobody reads', async () => {
		const { answer, asked, goOn, press } = atRest({ screen: false });
		void press();
		goOn();
		void press();
		await answer(DONE);
		expect(asked()).toEqual(['first', 'first']);
	});
});
