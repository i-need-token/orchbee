import { describe, expect, it } from 'vitest';

import type { ConversationRequestRecord } from '../../agent-conversation-model';
import type {
	LiveInterfaceIntent,
	LiveInterfaceOutcome,
	LiveInterfaceReading,
} from '../agent-conversation-live-contract';
import { LiveRequests } from '../LiveRequests';

/** A confirmation of `command`, offering to run it once or not, as Antigravity CLI draws one. */
function confirmation(command: string): LiveInterfaceReading {
	return {
		kind: 'read',
		surface: {
			dialog: 'command',
			kind: 'dialog',
			options: [
				{ label: 'Yes, run command', meaning: 'allow', number: 1, writesSettings: false },
				{ label: 'No, cancel', meaning: 'deny', number: 2, writesSettings: false },
			],
			subject: [command],
		},
	};
}

/** A question asked alone, whose last option opens a box for an answer of one's own. */
function question(writing: boolean): LiveInterfaceReading {
	return {
		kind: 'read',
		surface: {
			index: 1,
			kind: 'question',
			options: [
				{ label: 'apple', meaning: null, number: 1, writesSettings: false },
				{ label: 'Write-in...', meaning: 'write-in', number: 2, writesSettings: false },
			],
			question: 'Which fruit?',
			skippable: true,
			total: 1,
			writing,
		},
	};
}

/** The question at `index` of the three an Agent asks in one form, one at a time. */
function formQuestion(index: number): LiveInterfaceReading {
	const asked = question(false);
	if (asked.kind !== 'read' || asked.surface.kind !== 'question') return asked;
	const surface = { ...asked.surface, index, question: `Question ${String(index)}?`, total: 3 };
	return { kind: 'read', surface };
}

const INPUT_BOX: LiveInterfaceReading = {
	kind: 'read',
	surface: {
		busy: false,
		draft: false,
		kind: 'main',
		mode: null,
		model: null,
		models: null,
		subagent: null,
	},
};
const UNREADABLE: LiveInterfaceReading = { kind: 'unknown' };
const CONFIRMED: LiveInterfaceOutcome = { kind: 'confirmed' };
const UNKNOWN: LiveInterfaceOutcome = { kind: 'unknown' };

/** What a line says the person did: how the request ended, and the kind of option chosen here. */
function settled(line: ConversationRequestRecord): readonly [string, string | null] {
	const option = line.request.kind === 'approval' ? line.request.option : null;
	return [line.outcome, option?.kind ?? null];
}

/** Requests over an Agent whose screen answers each intent with the next of `outcomes`. */
function requests(...outcomes: LiveInterfaceOutcome[]) {
	const intents: LiveInterfaceIntent[] = [];
	const lines: ConversationRequestRecord[] = [];
	const act = (intent: LiveInterfaceIntent): Promise<LiveInterfaceOutcome> => {
		intents.push(intent);
		return Promise.resolve(outcomes.shift() ?? CONFIRMED);
	};
	const live = new LiveRequests(
		act,
		() => undefined,
		(line) => lines.push(line),
		false,
	);
	const shownId = (): string | null => live.pending()[0]?.id ?? null;
	const choose = (optionId: string) =>
		live.answer({ answers: [], command: null, note: null, optionId, requestId: shownId() ?? '' });
	return { choose, intents, lines, live, shownId };
}

describe('LiveRequests', () => {
	it('types the choice the person saw, naming the confirmation it answers', async () => {
		const { choose, intents, live } = requests(CONFIRMED);
		live.read(confirmation('npm test'));

		await expect(choose('1')).resolves.toEqual({ kind: 'done' });

		expect(intents).toEqual([
			{
				dialog: 'command',
				kind: 'choose',
				label: 'Yes, run command',
				option: 1,
				subject: ['npm test'],
			},
		]);
	});

	it('shows a confirmation asked again after the answer took effect as a new request', async () => {
		const { choose, live, shownId } = requests(CONFIRMED);
		live.read(confirmation('npm test'));
		const first = shownId();
		await choose('1');
		expect(shownId()).toBeNull();

		// The screen goes through a frame no surface matches and asks the same again.
		live.read(UNREADABLE);
		live.read(confirmation('npm test'));

		expect(shownId()).not.toBeNull();
		expect(shownId()).not.toBe(first);
		expect(live.askedIn()).toBe('conversation');
	});

	it('keeps a request through a screen that cannot be read, which hands over meanwhile', () => {
		const { live, shownId } = requests();
		live.read(confirmation('npm test'));
		const shown = shownId();

		live.read(UNREADABLE);
		expect(shownId()).toBeNull();
		expect(live.askedIn()).toBeNull();

		live.read(confirmation('npm test'));
		expect(shownId()).toBe(shown);
	});

	it('keeps a request under a page in the input box’s place, which asks only about a subagent’s call', () => {
		const { lines, live, shownId } = requests();
		live.read(confirmation('npm test'));
		const shown = shownId();

		live.read({ kind: 'read', surface: { asking: true, kind: 'page' } });
		expect(shownId()).toBeNull();
		expect(live.askedIn()).toBe('terminal');
		live.read({ kind: 'read', surface: { asking: false, kind: 'page' } });
		expect(live.askedIn()).toBe('nowhere');

		live.read(confirmation('npm test'));
		expect(shownId()).toBe(shown);
		expect(lines).toEqual([]);
	});

	it('leaves the choice made here, or that the terminal dealt with it, once the screen moves on', async () => {
		const { choose, lines, live } = requests(CONFIRMED);
		live.read(confirmation('npm test'));
		await choose('2');
		live.read(INPUT_BOX);
		live.read(confirmation('npm run build'));
		live.read(INPUT_BOX);

		expect(lines.map(settled)).toEqual([
			['answered', 'reject'],
			['elsewhere', null],
		]);
	});

	it('never types an answer again whose effect did not show, nor says who dealt with it', async () => {
		const { choose, intents, lines, live, shownId } = requests(UNKNOWN);
		live.read(confirmation('npm test'));

		await expect(choose('1')).resolves.toEqual({ kind: 'unconfirmed' });
		expect(intents).toHaveLength(1);
		expect(shownId()).not.toBeNull();

		live.read(INPUT_BOX);
		expect(lines).toEqual([]);
	});

	it('never hands the terminal a screen read on the way of an answer taken here', async () => {
		const { live, shownId } = requests(CONFIRMED);
		live.read(question(false));
		const other = { note: null, optionIds: [], other: 'pear', questionId: 'question' };
		const answered = live.answer({
			answers: [other],
			command: null,
			note: null,
			optionId: null,
			requestId: shownId() ?? '',
		});
		// The open box the answer is typed into, read before its outcome arrives.
		live.read(question(true));
		await answered;
		expect(live.askedIn()).toBe('conversation');

		live.read(INPUT_BOX);
		expect(live.askedIn()).toBe('nowhere');
	});

	it('goes from one question of several to the next, read before the answer is taken or after', async () => {
		const { live, shownId } = requests(CONFIRMED, CONFIRMED);
		const answer = () =>
			live.answer({
				answers: [{ note: null, optionIds: ['1'], other: null, questionId: 'question' }],
				command: null,
				note: null,
				optionId: null,
				requestId: shownId() ?? '',
			});
		const shown = (): readonly (string | undefined)[] => {
			const [request] = live.pending();
			return request?.kind === 'question'
				? [request.questions.questions[0]?.title, request.state]
				: [];
		};
		live.read(formQuestion(1));
		const first = answer();
		live.read(formQuestion(2));
		expect(shown()).toEqual(['Question 1?', 'submitting']);
		await first;
		expect(shown()).toEqual(['Question 2?', 'open']);

		await answer();
		// The answered question holds its place until the next one shows.
		expect(shown()).toEqual(['Question 2?', 'submitting']);
		live.read(formQuestion(1));
		expect(shown()).toEqual(['Question 1?', 'open']);

		// The form may end early, as where the turn is stopped.
		const last = answer();
		live.read(INPUT_BOX);
		await last;
		expect(live.pending()).toEqual([]);
	});

	it('refuses an answer to a request the screen moved on from', async () => {
		const { intents, live } = requests();
		live.read(confirmation('npm test'));
		const stale = live.pending()[0]?.id ?? '';
		live.read(INPUT_BOX);

		await expect(
			live.answer({ answers: [], command: null, note: null, optionId: '1', requestId: stale }),
		).resolves.toEqual({ kind: 'refused', reason: 'state-changed' });
		expect(intents).toEqual([]);
	});
});
