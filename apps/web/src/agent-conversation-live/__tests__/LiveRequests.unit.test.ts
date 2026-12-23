import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ConversationRequestRecord } from '../../agent-conversation-model';
import type {
	LiveInterfaceIntent,
	LiveInterfaceOutcome,
	LiveInterfaceReading,
	LiveInterfaceSurface,
} from '../live-interface-contract';
import { LiveDriver } from '../LiveDriver';
import { LivePageWatch } from '../LivePageWatch';
import { LiveRequests } from '../LiveRequests';
import { confirmation, CONFIRMED, inputBox, pageTitled, reply } from './live-screen-harness';
import { ownRecord, runs } from './subagent-record-harness';

/** A question asked alone, whose last option opens a box for an answer of one's own. */
function question(writing: { readonly text: string } | null): LiveInterfaceReading {
	return {
		kind: 'read',
		surface: {
			index: 1,
			kind: 'question',
			multiple: false,
			options: [
				{ checked: null, label: 'apple', meaning: null, number: 1, writesSettings: false },
				{
					checked: null,
					label: 'Write-in...',
					meaning: 'write-in',
					number: 2,
					writesSettings: false,
				},
			],
			question: 'Which fruit?',
			sideQuestion: null,
			skippable: true,
			total: 1,
			writing,
		},
	};
}

/** The question at `index` of the three an Agent asks in one form, one at a time. */
function formQuestion(index: number): LiveInterfaceReading {
	const asked = question(null);
	if (asked.kind !== 'read' || asked.surface.kind !== 'question') return asked;
	const surface = { ...asked.surface, index, question: `Question ${String(index)}?`, total: 3 };
	return { kind: 'read', surface };
}

const INPUT_BOX = inputBox();
const UNREADABLE: LiveInterfaceReading = { kind: 'unknown', request: false };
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
	const nothing = (): void => undefined;
	const driver = new LiveDriver(
		(intent) => {
			intents.push(intent);
			return Promise.resolve(reply(outcomes.shift() ?? CONFIRMED));
		},
		{ changed: nothing, handBack: nothing, settled: nothing },
	);
	const pages = new LivePageWatch(driver, nothing);
	const live = new LiveRequests(driver, pages, nothing, (line) => lines.push(line), false);
	/** Takes a reading of the Agent's screen, as everything that follows it does. */
	const read = (reading: LiveInterfaceReading): void => {
		pages.read(reading);
		live.read(reading);
	};
	const shownId = (): string | null => live.pending()[0]?.id ?? null;
	const choose = (optionId: string) =>
		live.answer({ answers: [], command: null, note: null, optionId, requestId: shownId() ?? '' });
	return { choose, intents, lines, live, read, shownId };
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe('LiveRequests', () => {
	it('types the choice the person saw, naming the confirmation it answers', async () => {
		const { choose, intents, read } = requests(CONFIRMED);
		read(confirmation('npm test'));

		await expect(choose('1')).resolves.toEqual({ kind: 'done' });

		expect(intents).toEqual([
			{
				dialog: 'command',
				kind: 'choose',
				label: 'Yes, run command',
				option: 1,
				subject: ['npm test'],
				title: 'Command',
			},
		]);
	});

	it('shows a command the screen cut short whole, and as the screen has it where two begin so', () => {
		const { live, read } = requests();
		const asked = (): unknown => {
			const [request] = live.pending();
			return request?.kind === 'approval' ? request.approval.subject : null;
		};
		const cut = 'npm test;\nnpm run build;...';
		read(confirmation(cut));
		expect(asked()).toEqual({ command: cut, kind: 'command' });

		const whole = 'npm test; npm run build; git push --force';
		live.recorded(ownRecord('unfinished', [runs(whole)]));
		expect(asked()).toEqual({ command: whole, kind: 'command' });

		const other = 'npm test; npm run build; git push';
		live.recorded(ownRecord('unfinished', [runs(whole), runs(other)]));
		expect(asked()).toEqual({ command: cut, kind: 'command' });
	});

	it('says why the Agent asks apart from what it asks about, and what an option covers', () => {
		const { live, read } = requests();
		type Dialog = Extract<LiveInterfaceSurface, { kind: 'dialog' }>;
		const labelled = (...labels: string[]): Dialog['options'] =>
			labels.map((label, index) => ({
				checked: null,
				label,
				meaning: null,
				number: index + 1,
				writesSettings: false,
			}));
		const shown = (surface: Omit<Dialog, 'detail' | 'kind' | 'question'>): unknown => {
			read({
				kind: 'read',
				surface: { ...surface, detail: [], kind: 'dialog', question: 'Allow it?' },
			});
			const [request] = live.pending();
			if (request?.kind !== 'approval') return null;
			const { explanation, options, outside, subject } = request.approval;
			return { explanation, outside, scopes: options.map(({ scope }) => scope), subject };
		};

		expect(
			shown({
				dialog: 'file-access',
				options: labelled('Yes, allow access', 'Yes, and always allow non-workspace access'),
				reason: 'outside workspace',
				subject: ['Read: C:\\elsewhere\\shape.png'],
				title: 'File access',
			}),
		).toEqual({
			explanation: null,
			outside: true,
			scopes: [null, { kind: 'outside' }],
			subject: { kind: 'access', path: 'C:\\elsewhere\\shape.png', reads: true },
		});

		const start = 'commands that start with';
		expect(
			shown({
				dialog: 'command',
				options: labelled(
					`Yes, and always allow in this conversation for ${start} 'git log'`,
					`Yes, and always allow for ${start} 'git log' (Persist to settings.json)`,
				),
				reason: 'A release is on its way.',
				subject: ['git log -3'],
				title: 'Command',
			}),
		).toEqual({
			explanation: 'A release is on its way.',
			outside: undefined,
			scopes: [
				{ kind: 'commands', start: 'git log' },
				{ kind: 'commands', start: 'git log' },
			],
			subject: { command: 'git log -3', kind: 'command' },
		});
	});

	it('shows a confirmation asked again after the answer took effect as a new request', async () => {
		const { choose, read, shownId } = requests(CONFIRMED);
		read(confirmation('npm test'));
		const first = shownId();
		await choose('1');
		expect(shownId()).toBeNull();

		// The screen goes through a frame no surface matches and asks the same again.
		read(UNREADABLE);
		read(confirmation('npm test'));

		expect(shownId()).not.toBeNull();
		expect(shownId()).not.toBe(first);
	});

	it('keeps a request through a moment that cannot be read, and hides it once that lasts', () => {
		const { read, shownId } = requests();
		read(confirmation('npm test'));
		const shown = shownId();

		// The screen reads so as the Agent draws.
		read(UNREADABLE);
		expect(shownId()).toBe(shown);
		vi.advanceTimersByTime(5000);
		expect(shownId()).toBeNull();

		read(confirmation('npm test'));
		expect(shownId()).toBe(shown);
	});

	it('goes on with a confirmation first read before the Agent had drawn all of it', () => {
		const { lines, live, read, shownId } = requests();
		const whole = confirmation('npm test');
		if (whole.kind !== 'read' || whole.surface.kind !== 'dialog') {
			throw new Error('A confirmation is a dialog.');
		}
		read({ kind: 'read', surface: { ...whole.surface, dialog: 'other', subject: [], title: '' } });
		const first = shownId();
		read(whole);

		expect(shownId()).toBe(first);
		expect(live.pending()).toMatchObject([
			{ approval: { subject: { command: 'npm test', kind: 'command' } } },
		]);
		expect(lines).toEqual([]);
	});

	it('goes on with a subagent’s request that the Agent names otherwise a moment later', () => {
		const { lines, read, shownId } = requests();
		const asks = (tool: string): LiveInterfaceReading =>
			inputBox({ subagent: { call: `${tool}(npm test)`, name: 'self: Helper', tool } });
		read(asks('RunCommand'));
		const first = shownId();
		read(asks('Bash'));

		expect(shownId()).toBe(first);
		expect(lines).toEqual([]);
	});

	it('hides a request under a page of the Agent’s, and has it back as it was', () => {
		const { lines, read, shownId } = requests();
		read(confirmation('npm test'));
		const shown = shownId();

		read(pageTitled('Tasks'));
		expect(shownId()).toBeNull();

		read(confirmation('npm test'));
		expect(shownId()).toBe(shown);
		expect(lines).toEqual([]);
	});

	it('leaves the choice made here, or that the terminal dealt with it, once the screen moves on', async () => {
		const { choose, lines, read } = requests(CONFIRMED);
		read(confirmation('npm test'));
		await choose('2');
		read(INPUT_BOX);
		read(confirmation('npm run build'));
		read(INPUT_BOX);

		expect(lines.map(settled)).toEqual([
			['answered', 'reject'],
			['elsewhere', null],
		]);
	});

	it('never types an answer again whose effect did not show, nor says who dealt with it', async () => {
		const { choose, intents, lines, read, shownId } = requests(UNKNOWN);
		read(confirmation('npm test'));

		await expect(choose('1')).resolves.toEqual({ kind: 'unconfirmed' });
		expect(intents).toHaveLength(1);
		expect(shownId()).not.toBeNull();

		read(INPUT_BOX);
		expect(lines).toEqual([]);
	});

	it('is over once answered, though the screen read last still shows the question', async () => {
		const { live, read, shownId } = requests(CONFIRMED);
		read(question(null));
		const other = { note: null, optionIds: [], other: 'pear', questionId: 'question' };
		const answered = live.answer({
			answers: [other],
			command: null,
			note: null,
			optionId: null,
			requestId: shownId() ?? '',
		});
		// The open box the answer is typed into, read before its outcome arrives.
		read(question({ text: '' }));
		await answered;
		expect(shownId()).toBeNull();

		read(INPUT_BOX);
		expect(shownId()).toBeNull();
	});

	it('goes from one question of several to the next, read before the answer is taken or after', async () => {
		const { live, read, shownId } = requests(CONFIRMED, CONFIRMED);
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
		read(formQuestion(1));
		const first = answer();
		read(formQuestion(2));
		expect(shown()).toEqual(['Question 1?', 'submitting']);
		await first;
		expect(shown()).toEqual(['Question 2?', 'open']);

		await answer();
		// The answered question holds its place until the next one shows.
		expect(shown()).toEqual(['Question 2?', 'submitting']);
		read(formQuestion(1));
		expect(shown()).toEqual(['Question 1?', 'open']);

		// The form may end early, as where the turn is stopped.
		const last = answer();
		read(INPUT_BOX);
		await last;
		expect(live.pending()).toEqual([]);
	});

	it('refuses an answer to a request the screen moved on from', async () => {
		const { intents, live, read } = requests();
		read(confirmation('npm test'));
		const stale = live.pending()[0]?.id ?? '';
		read(INPUT_BOX);

		await expect(
			live.answer({ answers: [], command: null, note: null, optionId: '1', requestId: stale }),
		).resolves.toEqual({ kind: 'refused', reason: 'state-changed' });
		expect(intents).toEqual([]);
	});
});
