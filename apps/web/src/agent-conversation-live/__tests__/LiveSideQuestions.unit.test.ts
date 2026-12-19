import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ConversationSideQuestion } from '../../agent-conversation-model';
import type {
	LiveInterfaceIntent,
	LiveInterfaceOutcome,
	LiveInterfaceReading,
	LiveInterfaceSideQuestion,
} from '../agent-conversation-live-contract';
import { LiveSideQuestions } from '../LiveSideQuestions';

const CONFIRMED: LiveInterfaceOutcome = { kind: 'confirmed' };

/** The Agent's input box, with the question asked on the side it shows above it, if any. */
function main(sideQuestion?: LiveInterfaceSideQuestion): LiveInterfaceReading {
	return {
		kind: 'read',
		surface: {
			busy: false,
			draft: false,
			kind: 'main',
			mode: null,
			model: null,
			models: null,
			subagent: null,
			...(sideQuestion === undefined ? {} : { sideQuestion }),
		},
	};
}

/** A page of the Agent's, as its help, which hides the question asked on the side. */
const PAGE: LiveInterfaceReading = { kind: 'read', surface: { asking: false, kind: 'page' } };

function message(text: string, localId = 'local-1') {
	return { attachments: [], localId, mode: null, text } as const;
}

/**
 * Side questions of an Agent whose screen answers each intent with `outcomes` in turn, then confirms,
 * the intents it took kept in order.
 */
function questions(outcomes: LiveInterfaceOutcome[] = [], lastEntry: string | null = 'turn-1') {
	const intents: LiveInterfaceIntent[] = [];
	const sides = new LiveSideQuestions(
		async (intent) => {
			intents.push(intent);
			return outcomes.shift() ?? CONFIRMED;
		},
		() => undefined,
		() => lastEntry,
		'idle',
	);
	const shown = (): readonly ConversationSideQuestion[] => sides.asked();
	return { intents, shown, sides };
}

describe('LiveSideQuestions', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('asks with the Agent’s command and shows the answer after the entry it was asked at', async () => {
		const { intents, shown, sides } = questions();
		const sent = sides.ask(message('/btw what time is it?'));
		expect(sides.ask(message('what time is it?'))).toBeNull();
		expect(await sent).toEqual({ kind: 'done' });
		expect(intents).toEqual([{ arguments: 'what time is it?', kind: 'command', name: 'btw' }]);
		expect(shown()).toMatchObject([
			{ after: 'turn-1', id: 'local-1', question: 'what time is it?', state: 'answering' },
		]);
		sides.read(main({ answer: null, question: 'what time is it?', state: 'answering' }));
		sides.read(
			main({ answer: 'It is **noon**.', question: 'what time is it?', state: 'answered' }),
		);
		expect(shown()).toMatchObject([{ answer: 'It is **noon**.', state: 'answered' }]);
	});

	it('says a question went without an answer once the input box shows without it', async () => {
		const { shown, sides } = questions();
		await sides.ask(message('/btw first'));
		sides.read(main({ answer: null, question: 'first', state: 'answering' }));
		sides.read(PAGE);
		expect(shown()).toMatchObject([{ canCancel: false, state: 'answering' }]);
		sides.read(main({ answer: null, question: 'first', state: 'answering' }));
		expect(shown()).toMatchObject([{ canCancel: true, state: 'answering' }]);
		sides.read(main());
		expect(shown()).toMatchObject([{ answer: null, canCancel: false, state: 'unanswered' }]);
	});

	it('keeps an answer whose words never arrive as one only the Agent’s screen shows', async () => {
		const { shown, sides } = questions();
		await sides.ask(message('/btw first'));
		sides.read(main({ answer: null, question: 'first', state: 'answered' }));
		expect(shown()).toMatchObject([{ state: 'answering' }]);
		await vi.advanceTimersByTimeAsync(2_000);
		expect(shown()).toMatchObject([{ answer: null, answerOnScreen: true, state: 'answered' }]);
		sides.read(main());
		expect(shown()).toMatchObject([{ answerOnScreen: false, state: 'answered' }]);
	});

	it('keeps each question apart, the person’s own words and the terminal’s alike', async () => {
		const { shown, sides } = questions();
		await sides.ask(message('/btw first'));
		sides.read(main({ answer: 'One.', question: 'first', state: 'answered' }));
		// Asked again in the Agent's terminal, in the same words.
		sides.read(main({ answer: null, question: 'first', state: 'answering' }));
		sides.read(main({ answer: 'Two.', question: 'first', state: 'answered' }));
		expect(shown()).toMatchObject([
			{ answer: 'One.', id: 'local-1', state: 'answered' },
			{ answer: 'Two.', question: 'first', state: 'answered' },
		]);
	});

	it('takes back a question the Agent refused, with why', async () => {
		const { shown, sides } = questions([{ kind: 'refused', reason: 'draft-present' }]);
		expect(await sides.ask(message('/btw first'))).toEqual({
			kind: 'refused',
			reason: 'draft-present',
		});
		expect(shown()).toEqual([]);
	});

	it('says a question the screen never showed got no answer', async () => {
		const { shown, sides } = questions();
		await sides.ask(message('/btw first'));
		sides.read(main());
		expect(shown()).toMatchObject([{ state: 'answering' }]);
		await vi.advanceTimersByTimeAsync(6_000);
		expect(shown()).toMatchObject([{ state: 'unanswered' }]);
	});

	it('asks once the turn under way ends, unless it was cancelled meanwhile', async () => {
		const { intents, shown, sides } = questions();
		sides.setActivity('working');
		const first = sides.ask(message('/btw first'));
		await vi.advanceTimersByTimeAsync(0);
		expect(intents).toEqual([]);
		expect(shown()).toMatchObject([{ canCancel: true, state: 'waiting' }]);
		sides.setActivity('idle');
		expect(await first).toEqual({ kind: 'done' });
		expect(intents).toHaveLength(1);
		expect(shown()).toMatchObject([{ state: 'answering' }]);

		sides.setActivity('working');
		const second = sides.ask(message('/btw second', 'local-2'));
		await vi.advanceTimersByTimeAsync(0);
		expect(await sides.cancel('local-2')).toEqual({ kind: 'done' });
		sides.setActivity('idle');
		expect(await second).toEqual({ kind: 'done' });
		expect(intents).toHaveLength(1);
		expect(shown().map(({ id }) => id)).toEqual(['local-1']);
	});

	it('cancels the question the screen answers, and only that one', async () => {
		const { intents, sides } = questions([CONFIRMED, { kind: 'refused', reason: 'state-changed' }]);
		await sides.ask(message('/btw first'));
		expect(await sides.cancel('local-1')).toEqual({ kind: 'refused', reason: 'state-changed' });
		expect(intents).toHaveLength(1);
		sides.read(main({ answer: null, question: 'first', state: 'answering' }));
		expect(await sides.cancel('local-1')).toEqual({ kind: 'refused', reason: 'state-changed' });
		expect(intents.at(-1)).toEqual({ kind: 'close-side-question' });
	});
});
