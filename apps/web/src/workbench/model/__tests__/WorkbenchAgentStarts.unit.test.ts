import type {
	TerminalPresentationId,
	WorkbenchAgentDraft,
} from '@orchbee/workbench-client-protocol';
import { describe, expect, it, vi } from 'vitest';

import type {
	LiveFirstMessage,
	LiveInterfaceReading,
	LiveInterfaceReply,
	LiveReturnedMessage,
} from '../../../agent-conversation-live';
import type { WorkbenchAgentStartProgress } from '../../types/workbench-agent-conversations';
import type { WorkbenchAgentDraftStart } from '../../types/workbench-agent-start';
import { WorkbenchAgentStarts } from '../WorkbenchAgentStarts';

// What the starting Agent asks shows as cards once their chunk loads, which these need not.
vi.mock('../../../agent-conversation-live', () => ({
	loadAgentConversationLive: () => new Promise(() => undefined),
}));

const TERMINAL = 'terminal' as TerminalPresentationId;
const DRAFT: WorkbenchAgentDraft = {
	choices: null,
	directory: null,
	machine: 'local',
	providerId: 'antigravity',
};
const FIRST = { sentAt: 1, text: 'Find why the cart total is off by a cent.' };
const TYPING = (): boolean => true;
const CONFIRMED: LiveInterfaceReply = {
	displaced: [],
	outcome: { answer: null, kind: 'confirmed' },
};

/** The Agent's input box, empty at rest, above which it says that `text` ended its last turn. */
function failedWith(text: string): LiveInterfaceReading {
	return {
		kind: 'read',
		surface: {
			atWork: null,
			busy: false,
			compactsAt: null,
			draft: null,
			ended: { kind: 'failed', step: null, text },
			kind: 'main',
			mode: null,
			model: null,
			models: null,
			queued: [],
			reply: null,
			retry: null,
			reviews: 0,
			shells: [],
			sideQuestion: null,
			subagent: null,
		},
	};
}

/**
 * A draft whose start the Session answers with `started`, and whose Agent's screen then reports each
 * step of the first message `report` is given. What goes to the Agent since is in `sent`, for `reply`
 * to answer the first one not answered yet.
 */
function startedDraft(started: WorkbenchAgentDraftStart) {
	let start: WorkbenchAgentStartProgress | null = null;
	let screen: LiveInterfaceReading = { kind: 'none' };
	let heard = (): void => undefined;
	const exited: LiveReturnedMessage[] = [];
	const returned: LiveReturnedMessage[] = [];
	const handed: string[] = [];
	const shown: (readonly LiveFirstMessage[])[] = [];
	const drafts: { readonly draft: WorkbenchAgentDraft; readonly kind: 'start' | 'update' }[] = [];
	const sent: string[] = [];
	const replies: ((reply: LiveInterfaceReply) => void)[] = [];
	const starts = new WorkbenchAgentStarts(
		{
			start: (_presentationId, draft) => {
				drafts.push({ draft, kind: 'start' });
				return Promise.resolve(started);
			},
			update: (_presentationId, draft) => {
				drafts.push({ draft, kind: 'update' });
				return Promise.resolve({ kind: 'updated' });
			},
		},
		{
			exitedAtStart: (_presentationId, message) => exited.push(message),
			handDraft: (_presentationId, text) => handed.push(text),
			returnMessage: (_presentationId, message) => returned.push(message),
			showFirst: (_presentationId, messages) => shown.push(messages),
		},
		{
			watch: () => ({
				close: () => undefined,
				getSnapshot: () => screen,
				getStart: () => start,
				subscribe: (listener) => {
					heard = listener;
					return () => undefined;
				},
			}),
		},
		(_presentationId, intent) => {
			sent.push(intent.kind === 'send' ? intent.text : intent.kind);
			return new Promise((resolve) => {
				replies.push(resolve);
			});
		},
		false,
	);
	const report = (next: Partial<WorkbenchAgentStartProgress>): void => {
		start = { answer: null, kind: 'send', reason: null, rows: null, state: 'starting', ...next };
		heard();
	};
	const reply = (given: LiveInterfaceReply): void => replies.shift()?.(given);
	/** What the Agent's screen shows from now on. */
	const setScreen = (next: LiveInterfaceReading): void => {
		screen = next;
		heard();
	};
	return { drafts, exited, handed, reply, report, returned, sent, setScreen, shown, starts };
}

describe('WorkbenchAgentStarts', () => {
	it('puts a start whose Agent never ran back to its draft, with what the Agent showed last', async () => {
		const { report, returned, starts } = startedDraft({ kind: 'started' });
		const ended = starts.send(TERMINAL, DRAFT, FIRST, TYPING);
		await vi.waitFor(() => expect(starts.view(TERMINAL).first?.step).toBe('starting'));
		report({ reason: 'exited', rows: ['Error: model not available.'], state: 'failed' });

		await expect(ended).resolves.toEqual({ kind: 'back', reason: 'exited' });
		expect(starts.view(TERMINAL)).toMatchObject({
			first: null,
			lastShown: { ran: true, rows: ['Error: model not available.'] },
			starting: false,
		});
		// The page shows until the Session puts the draft back in place of the terminal.
		expect(starts.shows(TERMINAL)).toBe(true);
		starts.sawDraft(TERMINAL);
		expect(starts.shows(TERMINAL)).toBe(false);
		expect(returned).toEqual([]);
	});

	it('gives the message back in the conversation of an Agent that took it and exited at once', async () => {
		const { exited, report, setScreen, starts } = startedDraft({ kind: 'started' });
		const ended = starts.send(TERMINAL, DRAFT, FIRST, TYPING);
		await vi.waitFor(() => expect(starts.view(TERMINAL).first?.step).toBe('starting'));
		setScreen({ kind: 'unknown', request: false });
		report({ state: 'delivered' });
		expect(starts.view(TERMINAL).first?.step).toBe('taken');
		setScreen({ kind: 'none' });

		await expect(ended).resolves.toEqual({ kind: 'running' });
		expect(exited).toEqual([{ refusal: null, text: FIRST.text }]);
		expect(starts.shows(TERMINAL)).toBe(false);
		expect(starts.agentOf(TERMINAL)).toBeUndefined();
	});

	it('has the conversation take over with a message whose turn failed before the record had it', async () => {
		// The screen may tell of the error before the start tells that the Agent took the message.
		for (const first of ['screen', 'start']) {
			const { report, setScreen, shown, starts } = startedDraft({ kind: 'started' });
			const ended = starts.send(TERMINAL, DRAFT, FIRST, TYPING);
			await vi.waitFor(() => expect(starts.view(TERMINAL).first?.step).toBe('starting'));
			if (first === 'start') report({ state: 'delivered' });
			setScreen(failedWith('No way through.'));
			if (first === 'screen') report({ state: 'delivered' });

			await expect(ended).resolves.toEqual({ kind: 'running' });
			expect(shown).toEqual([[{ ...FIRST, answer: null, error: 'No way through.' }]]);
			expect(starts.shows(TERMINAL)).toBe(false);
		}
	});

	it('gives the conversation that takes over what the Agent took since, which no record may hold', async () => {
		const next = {
			answer: null,
			error: null,
			sentAt: expect.any(Number),
			text: 'And the tax line.',
		};
		for (const held of [false, true]) {
			const { handed, reply, report, setScreen, shown, starts } = startedDraft({ kind: 'started' });
			const ended = starts.send(TERMINAL, DRAFT, FIRST, TYPING);
			const second = starts.sendNext(TERMINAL, 'second', next.text);
			await vi.waitFor(() => expect(starts.view(TERMINAL).first?.step).toBe('starting'));
			report({ state: 'delivered' });
			reply(CONFIRMED);
			await expect(second).resolves.toEqual({ kind: 'over' });
			if (held) starts.handOver(TERMINAL);
			else setScreen(failedWith('No way through.'));
			await expect(ended).resolves.toEqual({ kind: 'running' });
			const first = { ...FIRST, answer: null, error: held ? null : 'No way through.' };
			expect(shown).toEqual([[first, next]]);
			expect(handed).toEqual([]);
		}
	});

	it('gives back all the person sent where the Agent took it and exited', async () => {
		const { exited, reply, report, setScreen, shown, starts } = startedDraft({ kind: 'started' });
		const ended = starts.send(TERMINAL, DRAFT, FIRST, TYPING);
		const second = starts.sendNext(TERMINAL, 'second', 'And the tax line.');
		await vi.waitFor(() => expect(starts.view(TERMINAL).first?.step).toBe('starting'));
		setScreen({ kind: 'unknown', request: false });
		report({ state: 'delivered' });
		reply(CONFIRMED);
		await expect(second).resolves.toEqual({ kind: 'over' });
		const third = starts.sendNext(TERMINAL, 'third', 'And the shipping line.');
		setScreen({ kind: 'none' });
		await expect(ended).resolves.toEqual({ kind: 'running' });
		await expect(third).resolves.toEqual({ kind: 'over' });
		const text = [FIRST.text, 'And the tax line.', 'And the shipping line.'].join('\n\n');
		expect(exited).toEqual([{ refusal: null, text }]);
		expect(shown).toEqual([]);
	});

	it('shows what the terminal shows while the command that starts the Agent runs there without it', async () => {
		const { report, starts } = startedDraft({ kind: 'started' });
		void starts.send(TERMINAL, DRAFT, FIRST, TYPING);
		await vi.waitFor(() => expect(starts.view(TERMINAL).starting).toBe(true));
		const asks = ['Trust the tools of this folder? [y/n]'];
		report({ rows: [...asks] });
		const { lastShown } = starts.view(TERMINAL);
		expect(lastShown).toEqual({ ran: false, rows: asks });
		// The Session tells it anew with every change of the start.
		report({ rows: [...asks] });
		expect(starts.view(TERMINAL).lastShown).toBe(lastShown);
		// The person answered it there, and the Agent comes.
		report({ rows: null });
		expect(starts.view(TERMINAL)).toMatchObject({ first: { step: 'starting' }, lastShown: null });
	});

	it('gives a person who stops the start all they sent back as one text', async () => {
		const { handed, reply, report, returned, sent, starts } = startedDraft({ kind: 'started' });
		const ended = starts.send(TERMINAL, DRAFT, FIRST, TYPING);
		const second = starts.sendNext(TERMINAL, 'second', 'And the tax line.');
		// Pressed before the Session answered the start, it waits for the terminal the start gets.
		const stopped = starts.stop(TERMINAL);
		expect(sent).toEqual([]);
		await vi.waitFor(() => expect(sent).toEqual(['stop']));
		let done = false;
		void stopped.then(() => (done = true));
		reply(CONFIRMED);
		await new Promise((resolve) => setTimeout(resolve));
		// Only the Session knows whether the Agent had taken the message by then.
		expect(done).toBe(false);
		expect(starts.view(TERMINAL).starting).toBe(true);
		report({ reason: 'stopped', state: 'failed' });

		await expect(stopped).resolves.toEqual({ kind: 'done' });
		await expect(ended).resolves.toEqual({ kind: 'stopped' });
		await expect(second).resolves.toEqual({ kind: 'over' });
		expect(starts.view(TERMINAL)).toMatchObject({
			back: [{ asked: true, text: `${FIRST.text}\n\nAnd the tax line.` }],
			first: null,
			lastShown: null,
			next: [],
			starting: false,
		});
		expect(handed).toEqual([]);
		expect(returned).toEqual([]);
	});

	it('stops the turn of an Agent that took the first message, with what waits for it', async () => {
		const { handed, reply, report, sent, shown, starts } = startedDraft({ kind: 'started' });
		const ended = starts.send(TERMINAL, DRAFT, FIRST, TYPING);
		void starts.sendNext(TERMINAL, 'second', 'And the tax line.');
		const third = starts.sendNext(TERMINAL, 'third', 'And the shipping line.');
		await vi.waitFor(() => expect(starts.view(TERMINAL).starting).toBe(true));
		report({ state: 'delivered' });
		const stopped = starts.stop(TERMINAL);
		await vi.waitFor(() => expect(sent).toEqual(['And the tax line.', 'stop']));
		await expect(third).resolves.toEqual({ kind: 'over' });
		// The conversation takes over only once the Agent gave back what it had yet to begin.
		starts.handOver(TERMINAL);
		reply(CONFIRMED);
		await new Promise((resolve) => setTimeout(resolve));
		expect(starts.view(TERMINAL).starting).toBe(true);
		reply({ ...CONFIRMED, displaced: ['And the tax line.'] });
		await expect(stopped).resolves.toEqual({ kind: 'done' });
		await expect(ended).resolves.toEqual({ kind: 'running' });
		expect(handed).toEqual(['And the shipping line.\n\nAnd the tax line.']);
		expect(shown.flat().map(({ text }) => text)).toEqual([FIRST.text]);
	});

	it('keeps the one of two equal messages that a stop did not give back', async () => {
		const { handed, reply, report, sent, shown, starts } = startedDraft({ kind: 'started' });
		const ended = starts.send(TERMINAL, DRAFT, FIRST, TYPING);
		void starts.sendNext(TERMINAL, 'second', 'go on');
		const third = starts.sendNext(TERMINAL, 'third', 'go on');
		await vi.waitFor(() => expect(starts.view(TERMINAL).starting).toBe(true));
		report({ state: 'delivered' });
		await vi.waitFor(() => expect(sent).toEqual(['go on']));
		reply(CONFIRMED);
		await vi.waitFor(() => expect(sent).toEqual(['go on', 'go on']));
		reply(CONFIRMED);
		await expect(third).resolves.toEqual({ kind: 'over' });
		const stopped = starts.stop(TERMINAL);
		await vi.waitFor(() => expect(sent.at(-1)).toBe('stop'));
		reply({ ...CONFIRMED, displaced: ['go on'] });
		await expect(stopped).resolves.toEqual({ kind: 'done' });
		starts.handOver(TERMINAL);
		await expect(ended).resolves.toEqual({ kind: 'running' });
		expect(shown.flat().map(({ text }) => text)).toEqual([FIRST.text, 'go on']);
		expect(handed).toEqual(['go on']);
	});

	it('gives the running Agent’s conversation the first message it refused, or may have taken', async () => {
		const refused = startedDraft({ kind: 'started' });
		const ended = refused.starts.send(TERMINAL, DRAFT, FIRST, TYPING);
		await vi.waitFor(() => expect(refused.starts.view(TERMINAL).starting).toBe(true));
		refused.starts.writeText(TERMINAL, 'And the tax line.');
		refused.report({ reason: 'person-typed', state: 'failed' });
		await expect(ended).resolves.toEqual({ kind: 'running' });
		expect(refused.returned).toEqual([{ refusal: 'person-typed', text: FIRST.text }]);
		// What the person typed meanwhile goes along, as does what the box writes as it goes, and they
		// go on typing there.
		refused.starts.writeText(TERMINAL, 'And the tax line, too.');
		expect(refused.handed).toEqual(['And the tax line.', 'And the tax line, too.']);
		expect(refused.starts.takeKeys(TERMINAL)).toBe(true);

		const unsure = startedDraft({ kind: 'started' });
		// The box wrote the message as the person typed it, and sending it emptied the box.
		unsure.starts.writeText(TERMINAL, FIRST.text);
		const unsureEnded = unsure.starts.send(TERMINAL, DRAFT, FIRST, TYPING);
		await vi.waitFor(() => expect(unsure.starts.view(TERMINAL).starting).toBe(true));
		unsure.report({ state: 'unsure' });
		await expect(unsureEnded).resolves.toEqual({ kind: 'running' });
		expect(unsure.returned).toEqual([{ refusal: null, text: FIRST.text }]);
		expect(unsure.handed).toEqual([]);
	});

	it('keeps the first message the Agent took on the page until its conversation holds it', async () => {
		const { handed, report, returned, starts } = startedDraft({ kind: 'started' });
		const ended = starts.send(TERMINAL, DRAFT, FIRST, TYPING);
		await vi.waitFor(() => expect(starts.view(TERMINAL).starting).toBe(true));
		// The Panel shows the Agent's conversation from the start, before the Session reports the Agent.
		expect(starts.agentOf(TERMINAL)).toEqual({ provider: 'antigravity', state: 'working' });
		report({ state: 'waiting' });
		expect(starts.view(TERMINAL).first?.step).toBe('asking');
		vi.useFakeTimers();
		try {
			report({ state: 'delivered' });
			// Whatever the screen reports once the Agent took it, the message stays, and the page says
			// so where the conversation takes longer than any lookup usually does to hold it.
			report({ state: 'starting' });
			expect(starts.view(TERMINAL).first).toMatchObject({
				late: false,
				message: FIRST,
				step: 'taken',
			});
			vi.advanceTimersByTime(60_000);
			expect(starts.view(TERMINAL).first).toMatchObject({
				late: true,
				message: FIRST,
				step: 'taken',
			});
			expect(starts.shows(TERMINAL)).toBe(true);
		} finally {
			vi.useRealTimers();
		}

		// The conversation holds it: what the box held, and writes as it goes, is the conversation's.
		starts.writeText(TERMINAL, 'And the tax line.');
		starts.handOver(TERMINAL);
		starts.writeText(TERMINAL, 'And the tax line, too.');

		await expect(ended).resolves.toEqual({ kind: 'running' });
		expect(starts.shows(TERMINAL)).toBe(false);
		expect(handed).toEqual(['And the tax line.', 'And the tax line, too.']);
		expect(returned).toEqual([]);
		// The Agent stays the conversation's until the Session reports it, which says from then on.
		expect(starts.agentOf(TERMINAL)).toEqual({ provider: 'antigravity', state: 'working' });
		starts.retain(new Map([[TERMINAL, null]]));
		expect(starts.agentOf(TERMINAL)).toBeUndefined();
	});

	it('sends what the person sent since after the first message, before the conversation takes over', async () => {
		const { handed, reply, report, returned, sent, starts } = startedDraft({ kind: 'started' });
		const ended = starts.send(TERMINAL, DRAFT, FIRST, TYPING);
		const second = starts.sendNext(TERMINAL, 'second', 'And the tax line.');
		const third = starts.sendNext(TERMINAL, 'third', 'And the shipping line.');
		void starts.sendNext(TERMINAL, 'fourth', 'And the total in words.');
		await vi.waitFor(() => expect(starts.view(TERMINAL).starting).toBe(true));
		expect(sent).toEqual([]);

		report({ state: 'delivered' });
		expect(sent).toEqual(['And the tax line.']);
		starts.handOver(TERMINAL);
		expect(starts.view(TERMINAL).next.map(({ state }) => state)).toEqual([
			'goes',
			'waits',
			'waits',
		]);
		// One on its way can no longer be taken back, one that waits can.
		expect(starts.takeNext(TERMINAL, 'second', true)).toBe(false);
		expect(starts.takeNext(TERMINAL, 'third', true)).toBe(true);
		expect(starts.view(TERMINAL).back).toMatchObject([
			{ asked: true, text: 'And the shipping line.' },
		]);
		reply(CONFIRMED);
		await expect(second).resolves.toEqual({ kind: 'over' });
		await expect(third).resolves.toEqual({ kind: 'over' });
		expect(sent).toEqual(['And the tax line.', 'And the total in words.']);
		expect(starts.view(TERMINAL).starting).toBe(true);
		reply(CONFIRMED);
		await expect(ended).resolves.toEqual({ kind: 'running' });
		// What the page's box had yet to take goes along to the conversation's.
		expect(handed).toEqual(['And the shipping line.']);
		expect(returned).toEqual([]);
	});

	it('gives back what did not go in the order the person sent it', async () => {
		const failed = startedDraft({ kind: 'started' });
		const order: string[] = [];
		const settled = (name: string) => () => order.push(name);
		const ended = failed.starts.send(TERMINAL, DRAFT, FIRST, TYPING)?.then(settled('first'));
		const second = failed.starts.sendNext(TERMINAL, 'second', 'And the tax line.');
		const third = failed.starts.sendNext(TERMINAL, 'third', 'And the shipping line.');
		const all = [ended, second?.then(settled('second')), third?.then(settled('third'))];
		await vi.waitFor(() => expect(failed.starts.view(TERMINAL).starting).toBe(true));
		failed.report({ reason: 'exited', state: 'failed' });
		await Promise.all(all);
		// Each goes back before what the box holds, so the one sent first is the last to go back.
		expect(order).toEqual(['third', 'second', 'first']);
		await expect(second).resolves.toEqual({ kind: 'back', reason: 'exited-blank' });

		// One the Agent did not take for certain ends the sending: the conversation says so of that one,
		// and has those after it in its box.
		const unsure = startedDraft({ kind: 'started' });
		const running = unsure.starts.send(TERMINAL, DRAFT, FIRST, TYPING);
		void unsure.starts.sendNext(TERMINAL, 'second', 'And the tax line.');
		void unsure.starts.sendNext(TERMINAL, 'third', 'And the shipping line.');
		await vi.waitFor(() => expect(unsure.starts.view(TERMINAL).starting).toBe(true));
		// The conversation holds the first message before the Session reports that the Agent took it.
		unsure.starts.handOver(TERMINAL);
		unsure.reply({ displaced: [], outcome: { kind: 'unknown' } });
		await expect(running).resolves.toEqual({ kind: 'running' });
		expect(unsure.sent).toEqual(['And the tax line.']);
		expect(unsure.returned).toEqual([{ refusal: null, text: 'And the tax line.' }]);
		expect(unsure.handed).toEqual(['And the shipping line.']);
	});

	it('has the conversation show a command the person’s own shell runs, which no record will hold', async () => {
		const command = { sentAt: 1, text: '!npm test' };
		const given = [[{ ...command, answer: null, error: null }]];
		const taken = startedDraft({ kind: 'started' });
		const ended = taken.starts.send(TERMINAL, DRAFT, command, TYPING);
		await vi.waitFor(() => expect(taken.starts.view(TERMINAL).starting).toBe(true));
		taken.report({ state: 'delivered' });
		await expect(ended).resolves.toEqual({ kind: 'running' });
		expect(taken.shown).toEqual(given);

		// The conversation can show it from the Agent's screen before the start says it went.
		const seen = startedDraft({ kind: 'started' });
		const seenEnded = seen.starts.send(TERMINAL, DRAFT, command, TYPING);
		await vi.waitFor(() => expect(seen.starts.view(TERMINAL).starting).toBe(true));
		seen.starts.handOver(TERMINAL);
		await expect(seenEnded).resolves.toEqual({ kind: 'running' });
		expect(seen.shown).toEqual(given);
	});

	it('keeps its page until the earlier conversation it opens shows, and a draft that never started forgets that one', async () => {
		const conversationId = '0f8fad5b-d9cb-469f-a165-70867728950e';
		const opens = { ...DRAFT, choices: { conversationId, mode: null, model: null } };
		const opened = startedDraft({ kind: 'started' });
		opened.starts.writeText(TERMINAL, 'And the tax line.');
		const ended = opened.starts.resume(TERMINAL, DRAFT, conversationId, TYPING);
		await vi.waitFor(() => expect(opened.drafts).toHaveLength(1));
		expect(opened.starts.shows(TERMINAL)).toBe(true);
		opened.starts.handOver(TERMINAL);
		await expect(ended).resolves.toEqual({ kind: 'running' });
		expect(opened.starts.shows(TERMINAL)).toBe(false);
		expect(opened.handed).toEqual(['And the tax line.']);
		expect(opened.starts.takeKeys(TERMINAL)).toBe(true);
		expect(opened.drafts).toEqual([{ draft: opens, kind: 'start' }]);

		// The next first message begins a new conversation, as the page says.
		const kept = startedDraft({ kind: 'not-started', reason: 'busy' });
		await kept.starts.resume(TERMINAL, DRAFT, conversationId, TYPING);
		expect(kept.drafts).toEqual([
			{ draft: opens, kind: 'start' },
			{ draft: DRAFT, kind: 'update' },
		]);
	});

	it('goes by itself to the conversation its Tab was opened for, and not again once it came back', async () => {
		const choices = { conversationId: 'earlier', mode: null, model: null };
		const opens = { ...DRAFT, choices };
		const { drafts, starts } = startedDraft({ kind: 'not-started', reason: 'busy' });
		expect(starts.opens(TERMINAL, opens)).toBe(true);
		const ended = starts.open(TERMINAL, opens, TYPING);
		expect(starts.opens(TERMINAL, null)).toBe(true);
		await expect(ended).resolves.toEqual({ kind: 'back', reason: 'busy' });

		// The Presentation still holds that draft until the Session has the one without it.
		expect(starts.opens(TERMINAL, opens)).toBe(false);
		expect(starts.open(TERMINAL, opens, TYPING)).toBeNull();
		expect(starts.takeReturned(TERMINAL)).toBe('busy');
		expect(drafts).toEqual([
			{ draft: opens, kind: 'start' },
			{ draft: { ...DRAFT, choices: { ...choices, conversationId: null } }, kind: 'update' },
		]);
	});

	it('keeps the draft where its terminal never started', async () => {
		const { starts } = startedDraft({ kind: 'not-started', reason: 'busy' });

		await expect(starts.send(TERMINAL, DRAFT, FIRST, TYPING)).resolves.toEqual({
			kind: 'back',
			reason: 'busy',
		});
		// The Presentation never left its draft, so nothing holds the page.
		expect(starts.shows(TERMINAL)).toBe(false);
	});

	it('keeps the text of a start in the terminal that went back, with why, for the box', async () => {
		const { starts } = startedDraft({ kind: 'not-started', reason: 'unavailable' });
		starts.writeText(TERMINAL, 'Draft for the box.');

		await expect(starts.startInTerminal(TERMINAL, DRAFT)).resolves.toEqual({
			kind: 'back',
			reason: 'unavailable',
		});
		expect(starts.readText(TERMINAL)).toBe('Draft for the box.');
		expect(starts.takeReturned(TERMINAL)).toBe('unavailable');
		expect(starts.takeReturned(TERMINAL)).toBeNull();
	});
});
