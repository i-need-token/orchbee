import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
	AgentConversation,
	AgentConversationSource,
	AgentPage,
	BackgroundTask,
	ConversationAssistantMessage,
	ConversationFileChange,
	ConversationItem,
	ConversationPlan,
	ConversationSeparator,
	ConversationToolStep,
	ConversationTurn,
} from '../../agent-conversation-model';
import type {
	LiveInterfaceAct,
	LiveInterfaceReading,
	LiveInterfaceReply,
} from '../live-interface-contract';
import { LiveRecordFeed } from '../LiveRecordFeed';
import { record, shownMessages, turn } from './live-record-harness';
import { confirmation, CONFIRMED, inputBox, pageTitled, reply } from './live-screen-harness';
import { waits } from './live-terminal-harness';
import { ownRecord, runs, step as underWay } from './subagent-record-harness';
import { NOTHING_REMEMBERED } from '../nothing-remembered';

const TAKES = { commands: true, controlC: false, trust: false };

function conversationWith(
	source: AgentConversationSource,
	background: readonly BackgroundTask[],
): AgentConversation {
	return {
		background,
		context: null,
		entries: [],
		id: 'conversation',
		lastStep: null,
		nextMessage: null,
		parent: null,
		pullRequest: null,
		source,
		title: null,
		truncatedStart: false,
		workspace: null,
	};
}

/** `texts` as a record that says of none of its turns how it ended, or an error last in each. */
function unended(
	texts: readonly string[],
	ending: 'failed' | 'unfinished' = 'unfinished',
): AgentConversation {
	const whole = record(texts);
	const entries = whole.entries.map((entry) =>
		entry.kind === 'turn' ? { ...entry, ending } : entry,
	);
	return { ...whole, entries };
}

function task(id: string, kind: BackgroundTask['kind'], startedAt: number | null): BackgroundTask {
	return {
		canStop: false,
		conversation: null,
		description: null,
		endsAt: null,
		id,
		kind,
		nextFireAt: null,
		startedAt,
		state: kind === 'schedule' ? 'waiting' : 'running',
		stepId: null,
		title: id,
	};
}

/** What an Agent started at 10 and started again at 20 shows in the background, by the record of both runs. */
function shown(source: AgentConversationSource, agentStartedAt: number | null): readonly string[] {
	const conversation = conversationWith(source, [
		task('old command', 'command', 11),
		task('old schedule', 'schedule', 12),
		task('untimed', 'command', null),
		task('new command', 'command', 21),
	]);
	const feed = new LiveRecordFeed(conversation, 0, 'idle', {
		...NOTHING_REMEMBERED,
		act: null,
		takes: TAKES,
	});
	feed.setAgentStart(agentStartedAt);
	return feed.current().background.map(({ id }) => id);
}

/** An idle Agent's conversation, whose intents the test answers in the order they went. */
function opened(recorded = conversationWith('antigravity', [])) {
	const waiting: ((reply: LiveInterfaceReply) => void)[] = [];
	const act = vi.fn<LiveInterfaceAct>(() => new Promise((resolve) => waiting.push(resolve)));
	const draft: string[] = [];
	const feed = new LiveRecordFeed(recorded, 0, 'idle', {
		...NOTHING_REMEMBERED,
		act,
		handBack: (text) => draft.push(text),
		takes: TAKES,
	});
	feed.setInterface(inputBox());
	const { terminal } = feed;
	if (terminal === null) throw new Error('The feed acts on the Agent’s screen.');
	return {
		act,
		answer: async (answered: LiveInterfaceReply) => {
			waiting.shift()?.(answered);
			await vi.advanceTimersByTimeAsync(0);
		},
		/** What came back for the conversation's own draft once it no longer showed. */
		draft,
		feed,
		send: (text: string) => terminal.send({ attachments: [], localId: text, mode: null, text }),
		/** What the person sent that the conversation shows, with what the Agent answered to it. */
		sent: () =>
			feed.current().conversation.entries.flatMap((entry) => {
				if (entry.kind !== 'turn' || entry.prompt?.text.kind !== 'inline') return [];
				const { output, text } = entry.prompt;
				return [[text.text, output?.kind === 'inline' ? output.text : null]];
			}),
		terminal,
	};
}

/** The Agent's page with this title and these choices, each with its value, the last one marked. */
function choicesOn(
	title: string,
	choices: readonly (readonly [text: string, value: string | null])[],
	window: AgentPage['window'] = null,
): LiveInterfaceReading {
	const reading = pageTitled(title);
	if (reading.kind !== 'read' || reading.surface.kind !== 'page') return reading;
	const rows = choices.map(([text, value], index) => ({
		checked: null,
		kind: 'choice' as const,
		marked: index === choices.length - 1,
		nested: false,
		text,
		value,
	}));
	return {
		...reading,
		surface: { ...reading.surface, page: { ...reading.surface.page, rows, window } },
	};
}

/**
 * Antigravity CLI's list of the messages the conversation can go back to, which are `texts`, or the
 * last of them where `window` says it shows only those.
 */
function messageList(
	texts: readonly string[],
	window: AgentPage['window'] = null,
): LiveInterfaceReading {
	const choices = [...texts, '(current)'].map((text) => [text, null] as const);
	return choicesOn('Rewind Conversation', choices, window);
}

function separated(
	separator: ConversationSeparator['separator'],
	turns: ConversationSeparator['turns'] = [],
): ConversationSeparator {
	return {
		compaction: null,
		id: separator,
		kind: 'separator',
		origin: null,
		separator,
		settings: [],
		time: null,
		turns,
	};
}

/** `texts` as a conversation that went back to the message at `to` before the last of them went. */
function wentBack(texts: readonly string[], to: number): AgentConversation {
	const whole = record(texts);
	const turns = texts.slice(to, -1).map((text, index) => turn(String(to + index), text));
	return {
		...whole,
		entries: [
			...whole.entries.slice(0, to),
			separated('rewind', turns),
			...whole.entries.slice(-1),
		],
	};
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe('what a live conversation shows in the background', () => {
	it('drops what an earlier run of the Agent left going on, but the schedules Claude Code takes over', () => {
		expect(shown('antigravity', 20)).toEqual(['untimed', 'new command']);
		expect(shown('claude-code', 20)).toEqual(['old schedule', 'untimed', 'new command']);
		expect(shown('antigravity', null)).toHaveLength(4);
	});

	it('stops the one of two equal commands that was chosen, which the record says only later', async () => {
		const twice = (id: string) => ({ ...task(id, 'command', null), title: 'npm run dev' });
		const { act, answer, feed, terminal } = opened(
			conversationWith('antigravity', [twice('earlier'), twice('later')]),
		);
		const stopping = terminal.stopBackground('earlier');
		await vi.advanceTimersByTimeAsync(0);
		// The Agent lists the latest first.
		const intent = { above: 1, command: 'npm run dev', kind: 'stop-task' };
		expect(act.mock.calls[0]?.[0]).toEqual(intent);
		await answer(reply(CONFIRMED));
		await expect(stopping).resolves.toEqual({ kind: 'done' });
		expect(feed.current().background.map(({ id }) => id)).toEqual(['later']);
	});

	it('stops the schedule that was chosen, which the Agent lists by when it started', async () => {
		const startedAt = Date.UTC(2026, 0, 5, 9, 0, 12);
		vi.setSystemTime(startedAt + 3_600_000);
		const { act, answer, feed, terminal } = opened(
			conversationWith('antigravity', [
				task('stopped by hand', 'schedule', startedAt),
				task('chosen', 'schedule', startedAt + 20_000),
				task('later', 'schedule', startedAt + 40_000),
			]),
		);
		const stopping = terminal.stopBackground('chosen');
		await vi.advanceTimersByTimeAsync(0);
		await answer(reply(CONFIRMED));
		// The clock of the Agent's computer may be that of another place.
		feed.setInterface(
			choicesOn('Tasks', [
				['[14:30:52] cron (every hour)', 'running'],
				['[14:30:32] cron (every hour)', 'running'],
				['[14:30:12] cron (every hour)', 'cancelled'],
			]),
		);
		await vi.advanceTimersByTimeAsync(0);
		const row = { above: 0, text: '[14:30:32] cron (every hour)' };
		const intent = { key: 'k', kind: 'press-key', page: 'Tasks', row };
		expect(act.mock.calls[1]?.[0]).toEqual(intent);
		await answer(reply(CONFIRMED));
		await answer(reply(CONFIRMED));
		await expect(stopping).resolves.toEqual({ kind: 'done' });
		expect(feed.current().background.map(({ id }) => id)).toEqual(['later']);
	});

	it('drops what the record leaves going on once the Agent has counted none of it at rest for a while', async () => {
		const server = task('server', 'command', Date.now());
		const { feed } = opened(
			conversationWith('antigravity', [server, task('reviewer', 'subagent', Date.now())]),
		);
		const after = async (counted: Parameters<typeof inputBox>[0]) => {
			feed.setInterface(inputBox(counted));
			await vi.advanceTimersByTimeAsync(10_000);
			return feed.current().background.map(({ id }) => id);
		};
		// The record may tell of a start before the Agent counts it.
		feed.setInterface(inputBox({ atWork: { subagents: 0, tasks: 0 } }));
		await vi.advanceTimersByTimeAsync(1_000);
		const both = ['server', 'reviewer'];
		await expect(after({ atWork: { subagents: 1, tasks: 1 } })).resolves.toEqual(both);
		await expect(after({ atWork: null })).resolves.toEqual(both);
		const none = { subagents: 0, tasks: 0 };
		await expect(after({ atWork: none, busy: true })).resolves.toEqual(both);
		await expect(after({ atWork: { ...none, tasks: 1 } })).resolves.toEqual(['server']);
		await expect(after({ atWork: none })).resolves.toEqual([]);
		// The Agent sets the subagent to work again.
		const again = task('reviewer', 'subagent', Date.now());
		feed.show(conversationWith('antigravity', [server, again]), 0);
		await expect(after({ atWork: { ...none, subagents: 1 } })).resolves.toEqual(['reviewer']);
	});

	it('leaves out at once what was over before the conversation opened', () => {
		const { feed } = opened(conversationWith('antigravity', [task('server', 'command', 11)]));
		feed.setInterface(inputBox({ atWork: { subagents: 0, tasks: 0 } }));
		expect(feed.current().background).toEqual([]);
	});
});

describe('what a live conversation says the Agent does', () => {
	it('takes it from the Agent’s screen, and from the Session while that does not say', () => {
		const { feed } = opened(unended(['one']));
		const state = () => feed.current().activity?.state;
		// A command left running in the background has the Session see it at work.
		feed.setActivity('working');
		expect(state()).toBe('idle');

		feed.setInterface({ kind: 'unknown', request: false });
		expect(state()).toBe('idle');
		feed.setActivity('waiting');
		expect(state()).toBe('waiting');

		feed.setInterface(inputBox({ busy: true }));
		expect(state()).toBe('working');
		// A page says nothing of the turn behind it, which may end while it shows.
		feed.setInterface(pageTitled('Settings'));
		expect(state()).toBe('working');
		feed.setActivity('idle');
		expect(state()).toBe('idle');
		// It waits for a command the person runs in their own shell as at work, though in no turn.
		const shell = { command: 'make', hidden: 0, output: '', state: 'awaited' } as const;
		feed.setInterface(inputBox({ busy: true, shells: [shell] }));
		expect(state()).toBe('awaiting-command');

		feed.setInterface(inputBox({ busy: true }));
		feed.setInterface({ kind: 'none' });
		expect(state()).toBe('idle');
	});

	it.each([
		['after a turn', record(['one'])],
		['before the first', conversationWith('antigravity', [])],
	])('takes an Agent to rest that seemed at work as a page opened, %s', (_when, recorded) => {
		const { feed } = opened(recorded);
		feed.setInterface(inputBox());
		feed.setInterface(inputBox({ busy: true }));
		feed.setInterface(pageTitled('Settings'));
		expect(feed.current().activity?.state).toBe('idle');
	});

	it('takes an Agent that waits for the person on a page of its own to rest once its turn is over', () => {
		const { feed } = opened();
		const state = () => feed.current().activity?.state;
		// As in a window opened while the page shows, with nothing read of the Agent before.
		feed.setInterface({ kind: 'none' });
		feed.setActivity('waiting');
		expect(state()).toBe('waiting');
		feed.setInterface(pageTitled('Settings'));
		expect(state()).toBe('idle');
	});

	it('takes an Agent to rest behind a screen nothing can read once its turn is over', async () => {
		const { feed } = opened(record(['one']));
		feed.setInterface(inputBox({ busy: true }));
		feed.setInterface({ kind: 'unknown', request: false });
		feed.setActivity('waiting');
		expect(feed.current().activity?.state).toBe('waiting');
		await vi.advanceTimersByTimeAsync(5000);
		expect(feed.current().agentScreenUnread?.kind).toBe('screen');
		expect(feed.current().activity?.state).toBe('idle');
	});
});

describe('a turn whose record does not say how it ended', () => {
	const failed = (step: number) =>
		inputBox({
			ended: {
				kind: 'failed',
				step,
				text: 'agent executor error: Error 503, Message: Overloaded., Status: UNAVAILABLE, Details: []',
			},
		});

	it('took as long as it was seen under way, where the record tells only when its answer began', () => {
		vi.setSystemTime(10_000);
		const started = (whole: AgentConversation, durationMs: number): AgentConversation => ({
			...whole,
			entries: whole.entries.map((entry) => ({ ...entry, durationMs, startedAt: 10_000 })),
		});
		const { feed } = opened(started(unended(['one']), 0));
		const durations = () =>
			feed
				.current()
				.conversation.entries.map((entry) => (entry.kind === 'turn' ? entry.durationMs : null));
		feed.setInterface(inputBox({ busy: true }));
		vi.setSystemTime(90_000);
		feed.setInterface(inputBox());
		vi.setSystemTime(95_000);
		feed.show(started(record(['one']), 5_000), 0);
		expect(durations()).toEqual([80_000]);
	});

	it('goes on for a moment after the screen says it is over, unless its record or that screen tells its end', async () => {
		const { feed } = opened(unended(['one']));
		const endings = () =>
			feed
				.current()
				.conversation.entries.flatMap((entry) => (entry.kind === 'turn' ? [entry.ending] : []));
		feed.setInterface(inputBox({ busy: true }));
		feed.setInterface(inputBox());
		expect(endings()).toEqual([null]);
		feed.show(record(['one']), 0);
		expect(endings()).toEqual(['completed']);

		feed.show(unended(['one', 'two']), 0);
		feed.setInterface(inputBox({ busy: true }));
		feed.setInterface(inputBox({ ended: { kind: 'interrupted' } }));
		expect(endings()).toEqual([expect.anything(), 'interrupted']);

		feed.show(unended(['one', 'two', 'three'], 'failed'), 0);
		feed.setInterface(inputBox({ busy: true }));
		feed.setInterface(inputBox());
		expect(endings()).toEqual([expect.anything(), 'interrupted', null]);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(endings()).toEqual([expect.anything(), 'interrupted', 'failed']);
	});

	it('was not stopped by the person where an earlier run left it, unless they were seen to', () => {
		const stopped = inputBox({ ended: { kind: 'interrupted' } });
		const recorded = (about: Partial<ConversationTurn>): AgentConversation => ({
			...record([]),
			entries: [{ ...turn('0', 'one'), ending: 'unfinished', startedAt: 50_000, ...about }],
		});
		const ending = (feed: LiveRecordFeed) => {
			const [entry] = feed.current().conversation.entries;
			return entry?.kind === 'turn' ? entry.ending : null;
		};

		// The start of a run is known only once the Session finds it in the conversation.
		const { feed: open } = opened(recorded({}));
		open.setAgentStart(Infinity);
		open.setInterface(stopped);
		expect(ending(open)).toBe('unfinished');
		open.setAgentStart(90_000);
		expect(ending(open)).toBe('unfinished');
		open.setAgentStart(40_000);
		expect(ending(open)).toBe('interrupted');

		const calledOff = recorded({ calledOff: true, ending: 'interrupted' });
		const { feed: closed } = opened(calledOff);
		closed.setAgentStart(40_000);
		expect(ending(closed)).toBe('interrupted');
		closed.setAgentStart(90_000);
		expect(ending(closed)).toBe('unfinished');

		const { feed: seen } = opened(calledOff);
		seen.setAgentStart(40_000);
		seen.setInterface(stopped);
		seen.setAgentStart(90_000);
		expect(ending(seen)).toBe('interrupted');
	});

	it('goes on for a moment after its record has it, which the screen may still be about to tell', async () => {
		const begun = unended(['one']);
		const entries = begun.entries.map((entry) => ({ ...entry, startedAt: Date.now() }));
		const { feed } = opened({ ...begun, entries });
		const ending = () => {
			const [entry] = feed.current().conversation.entries;
			return entry?.kind === 'turn' ? entry.ending : null;
		};
		expect(ending()).toBeNull();
		await vi.advanceTimersByTimeAsync(1_000);
		expect(ending()).toBe('unfinished');
	});

	it('goes on after the compaction that cut it and that its record ends with, while the Agent works', () => {
		const cut = { ...turn('0', 'one'), compacted: true, ending: 'unfinished' as const };
		const { feed } = opened({ ...record([]), entries: [cut, separated('compaction')] });
		const entries = () =>
			feed
				.current()
				.conversation.entries.map((entry) =>
					entry.kind === 'turn' ? entry.ending : entry.separator,
				);
		feed.setInterface(inputBox({ busy: true }));
		expect(entries()).toEqual(['completed', 'compaction', null]);
		feed.setInterface(inputBox());
		expect(entries()).toEqual(['unfinished', 'compaction']);

		// The person's own command to compact is over with it, though the screen still says it goes on.
		const { prompt, ...asked } = turn('0', '/compact');
		const command = prompt === null ? null : { ...prompt, via: 'command' as const };
		const own = { ...asked, compacted: true, prompt: command };
		feed.show({ ...record([]), entries: [own, separated('compaction')] }, 0);
		feed.setInterface(inputBox({ busy: true }));
		expect(entries()).toEqual(['completed', 'compaction']);
	});

	it('ends as the Agent’s screen said of that turn, whichever of the two comes first', () => {
		const { feed } = opened(unended(['one']));
		const turns = () =>
			feed
				.current()
				.conversation.entries.flatMap((entry) => (entry.kind === 'turn' ? [entry] : []));
		const endings = () => turns().map(({ ending }) => ending);
		feed.setInterface(inputBox({ ended: { kind: 'interrupted' } }));
		expect(endings()).toEqual(['interrupted']);

		// The screen still says it of the turn before while the record has the next.
		feed.show(unended(['one', 'two']), 0);
		expect(endings()).toEqual(['interrupted', 'unfinished']);
		feed.setInterface(inputBox({ busy: true }));
		expect(endings()).toEqual(['interrupted', null]);
		feed.setInterface(failed(3));
		expect(endings()).toEqual(['interrupted', 'failed']);
		expect(turns()[1]?.items).toMatchObject([{ cause: 'server', kind: 'error' }]);

		// The next turn failed before the record has it.
		feed.setInterface(inputBox({ busy: true }));
		feed.setInterface(failed(5));
		expect(endings()).toEqual(['interrupted', 'failed']);
		feed.show(unended(['one', 'two', 'three']), 0);
		expect(endings()).toEqual(['interrupted', 'failed', 'failed']);
	});

	it('was stopped once the screen says so, though its record comes only after, and not the one before', async () => {
		const { answer, feed, send } = opened(unended(['one']));
		const endings = () =>
			feed
				.current()
				.conversation.entries.flatMap((entry) => (entry.kind === 'turn' ? [entry.ending] : []));
		await vi.advanceTimersByTimeAsync(1_000);
		void send('two');
		await answer(reply(CONFIRMED));
		feed.setInterface(inputBox({ busy: true }));
		expect(endings()).toEqual(['unfinished', null]);
		feed.setInterface(inputBox({ ended: { kind: 'interrupted' } }));
		expect(endings()).toEqual(['unfinished', 'interrupted']);
		feed.show(unended(['one', 'two']), 0);
		expect(endings()).toEqual(['unfinished', 'interrupted']);
	});

	it('fails at the step after its last, though it failed before it was seen under way', async () => {
		const { answer, feed, send } = opened();
		const endings = () =>
			feed
				.current()
				.conversation.entries.flatMap((entry) =>
					entry.kind === 'turn' ? [[entry.prompt?.id, entry.ending]] : [],
				);
		const sends = async (text: string) => {
			void send(text);
			await answer(reply(CONFIRMED));
		};
		await sends('one');
		feed.show({ ...unended(['one']), lastStep: 0 }, 0);
		expect(endings()).toEqual([['0', null]]);
		feed.setInterface(failed(1));
		expect(endings()).toEqual([['0', 'failed']]);

		// Of the turn before, nothing else tells how it ended, and the record lacks the one that failed.
		feed.show({ ...unended(['one', 'two']), lastStep: 2 }, 0);
		feed.setInterface(failed(5));
		expect(endings().at(-1)).toEqual(['1', 'unfinished']);
		feed.show({ ...unended(['one', 'two', 'three']), lastStep: 4 }, 0);
		expect(endings()).toEqual([
			['0', 'failed'],
			['1', 'unfinished'],
			['2', 'failed'],
		]);
	});

	describe('and that failed before the Agent asked its model', () => {
		const refused = inputBox({
			ended: {
				kind: 'failed',
				step: null,
				text: 'Eligibility check failed: Get "https://www.example.com/userinfo": EOF',
			},
		});
		/** Each of the person's messages by its id, a sent one's as `sent`, with how its turn ended. */
		const turns = (feed: LiveRecordFeed) =>
			feed.current().conversation.entries.flatMap((entry) => {
				if (entry.kind !== 'turn' || entry.prompt === null) return [];
				const { id } = entry.prompt;
				const error = entry.items.find((item) => item.kind === 'error');
				return [`${id.startsWith('sent-') ? 'sent' : id}: ${error?.cause ?? entry.ending}`];
			});

		it('stands with the error where the record never has it, however often it fails the same way', async () => {
			const { answer, feed, send } = opened(record(['one']));
			void send('two');
			feed.setInterface(refused);
			await answer(reply(CONFIRMED));
			expect(turns(feed)).toEqual(['0: completed', 'sent: network']);
			await vi.advanceTimersByTimeAsync(60_000);
			expect(turns(feed)).toEqual(['0: completed', 'sent: network']);
			expect(feed.current().handedBack).toEqual([]);

			// The screen says the same all along where the Agent is quicker than it is read.
			void send('two');
			await answer(reply(CONFIRMED));
			expect(turns(feed)).toEqual(['0: completed', 'sent: network', 'sent: null']);
			await vi.advanceTimersByTimeAsync(1_000);
			expect(turns(feed)).toEqual(['0: completed', 'sent: network', 'sent: network']);

			// The same words again, which get through, are another message.
			void send('two');
			await answer(reply(CONFIRMED));
			feed.setInterface(inputBox({ busy: true }));
			feed.show(record(['one', 'two']), 0);
			feed.setInterface(inputBox());
			await vi.advanceTimersByTimeAsync(60_000);
			expect(turns(feed)).toEqual([
				'0: completed',
				'sent: network',
				'sent: network',
				'1: completed',
			]);
		});

		it('gives way to its record, which may come before or after the screen tells of the error', async () => {
			const { answer, feed, send } = opened(record(['one']));
			void send('two');
			await answer(reply(CONFIRMED));
			feed.setInterface(refused);
			feed.show(unended(['one', 'two']), 0);
			expect(turns(feed)).toEqual(['0: unfinished', '1: network']);

			void send('two');
			await answer(reply(CONFIRMED));
			feed.show(unended(['one', 'two', 'two']), 0);
			await vi.advanceTimersByTimeAsync(1_000);
			expect(turns(feed)).toEqual(['0: unfinished', '1: network', '2: network']);
		});

		it('gives way to its record however late that has it, and to no other message', async () => {
			const { answer, feed, send } = opened(record(['one']));
			void send('two');
			await answer(reply(CONFIRMED));
			feed.setInterface(refused);
			// What the person typed in the terminal is no copy of it.
			feed.show(record(['one', 'typed there']), 0);
			expect(turns(feed)).toEqual(['0: completed', 'sent: network', '1: completed']);
			await vi.advanceTimersByTimeAsync(60_000);
			feed.show(record(['one', 'typed there', 'two']), 0);
			expect(turns(feed)).toEqual(['0: completed', '1: completed', '2: completed']);
		});

		it('fails with what waited in the queue behind it, each by the error of its own turn', async () => {
			const { answer, feed, send, terminal } = opened(record(['one']));
			void send('two');
			await answer(reply(CONFIRMED));
			feed.setInterface(inputBox({ busy: true }));
			void terminal.send({ attachments: [], localId: 'three', mode: 'after-turn', text: 'three' });
			await answer(reply(CONFIRMED));
			const queued = () => feed.current().queue.map(({ text }) => text);
			feed.setInterface(inputBox({ busy: true, queued: [waits('three')] }));
			await vi.advanceTimersByTimeAsync(1_000);
			expect(queued()).toEqual(['three']);

			// The Agent takes the queue as the turn before it ends, whose error is not its own.
			feed.setInterface(refused);
			expect(turns(feed).slice(0, 2)).toEqual(['0: completed', 'sent: network']);
			expect(turns(feed)).not.toEqual(['0: completed', 'sent: network', 'sent: network']);
			feed.setInterface(inputBox({ busy: true }));
			await vi.advanceTimersByTimeAsync(30_000);
			expect(queued()).toEqual([]);
			expect(turns(feed)).toEqual(['0: completed', 'sent: network', 'sent: null']);
			feed.setInterface(refused);
			await vi.advanceTimersByTimeAsync(60_000);
			expect(turns(feed)).toEqual(['0: completed', 'sent: network', 'sent: network']);
			expect(feed.current().handedBack).toEqual([]);
		});

		it('fails with what waited in the queue where the Agent was quicker than its screen is read', async () => {
			const { answer, feed, terminal } = opened(record(['one']));
			feed.setInterface(inputBox({ busy: true }));
			for (const text of ['two', 'three']) {
				void terminal.send({ attachments: [], localId: text, mode: 'after-turn', text });
				await answer(reply(CONFIRMED));
			}
			feed.setInterface(inputBox({ busy: true, queued: [waits('two'), waits('three')] }));
			await vi.advanceTimersByTimeAsync(1_000);
			feed.setInterface(refused);
			await vi.advanceTimersByTimeAsync(60_000);
			expect(turns(feed)).toEqual(['0: completed', 'sent: network', 'sent: network']);
			expect(feed.current().handedBack).toEqual([]);
			// The record may join them all the same.
			feed.show(record(['one', 'two\nthree']), 0);
			expect(turns(feed)).toEqual(['0: completed', '1: completed']);
		});

		it('stands with those sent before the conversation showed, but for what the record has, or comes back', async () => {
			const error = 'Get "https://www.example.com/userinfo": EOF';
			const first = { answer: null, error, sentAt: 1, text: 'one' };
			const next = ['two', 'three'].map((text) => ({ answer: null, error: null, sentAt: 1, text }));
			const { feed } = opened();
			feed.setInterface(inputBox({ busy: true, queued: [waits('two'), waits('three')] }));
			feed.showFirst([first, ...next]);
			expect(turns(feed)).toEqual(['sent: network']);
			expect(feed.current().queue.map(({ text }) => text)).toEqual(['two', 'three']);
			feed.setInterface(inputBox({ busy: true }));
			feed.setInterface(refused);
			await vi.advanceTimersByTimeAsync(60_000);
			expect(turns(feed)).toEqual(['sent: network', 'sent: network', 'sent: network']);

			// The Agent took the last one with the one before it, and let go of it.
			const { feed: other } = opened(record(['two']));
			other.showFirst([first, ...next]);
			await vi.advanceTimersByTimeAsync(60_000);
			expect(turns(other)).toEqual(['sent: network', '0: completed']);
			expect(other.current().handedBack?.map(({ text }) => text)).toEqual(['three']);
			expect(other.current().queue).toEqual([]);
		});

		it('is not told of by a screen that shows something else, nor of a turn that goes on after all', async () => {
			const { answer, feed, send } = opened(record(['one']));
			void send('two');
			await answer(reply(CONFIRMED));
			feed.setInterface(refused);
			void send('three');
			feed.setInterface({ kind: 'unknown', request: false });
			await answer(reply(CONFIRMED));
			await vi.advanceTimersByTimeAsync(1_000);
			expect(turns(feed)).toEqual(['0: completed', 'sent: network', 'sent: null']);
			feed.setInterface(confirmation('make'));
			expect(turns(feed)).toEqual(['0: completed', 'sent: network', 'sent: null']);
			feed.setInterface(inputBox());

			// The error of the turn before still stood there as the Agent took the message.
			const slow = opened(record(['one']));
			void slow.send('two');
			await slow.answer(reply(CONFIRMED));
			slow.feed.setInterface(refused);
			void slow.send('three');
			await slow.answer(reply(CONFIRMED));
			await vi.advanceTimersByTimeAsync(1_000);
			slow.feed.setInterface(inputBox({ busy: true }));
			expect(turns(slow.feed)).toEqual(['0: completed', 'sent: network', 'sent: null']);
		});
	});
});

describe('the answer the Agent writes', () => {
	it('grows at the end of the turn under way until the record has it', () => {
		const recorded = { ...unended(['one']), lastStep: 0, nextMessage: 'first' };
		const { feed } = opened(recorded);
		const writes = (step: number, text: string): void => {
			feed.setInterface(inputBox({ busy: true, reply: { step, text } }));
		};
		const items = () =>
			feed
				.current()
				.conversation.entries.flatMap((entry) =>
					entry.kind === 'turn'
						? entry.items.map((item) =>
								item.kind === 'assistant-message' && item.text.kind === 'inline'
									? `${item.id}: ${item.text.text}${item.writing ? '…' : ''}`
									: item.kind,
							)
						: [],
				);
		writes(1, 'The');
		writes(1, 'The total');
		expect(items()).toEqual(['first: The total…']);
		// It is whole a moment before the record has it.
		feed.setInterface(inputBox({ busy: true }));
		expect(items()).toEqual(['first: The total…']);
		const first = (text: string): ConversationAssistantMessage => ({
			id: 'first',
			kind: 'assistant-message',
			role: null,
			text: { kind: 'inline', text },
			time: null,
			writing: false,
		});
		const records = (lastStep: number, ...what: ConversationItem[]): void => {
			const entries = recorded.entries.map((entry) =>
				entry.kind === 'turn' ? { ...entry, items: what } : entry,
			);
			feed.show({ ...recorded, entries, lastStep, nextMessage: 'second' }, 0);
		};
		records(1, first('The total is 3.'));
		writes(1, 'The total');
		expect(items()).toEqual(['first: The total is 3.']);

		// Its connection broke, and the Agent writes the answer anew.
		records(2, first('The total is'), {
			cause: 'network',
			id: 'broke',
			kind: 'error',
			resetsAt: null,
			text: { kind: 'inline', text: 'Connection reset' },
			time: null,
		});
		expect(items()).toEqual(['first: The total is', 'error']);
		writes(3, 'The sum');
		expect(items()).toEqual(['error', 'second: The sum…']);

		// The record may be late with the last of a turn.
		writes(3, 'The sum is 3.');
		feed.setInterface(inputBox());
		vi.advanceTimersByTime(1_000);
		expect(items()).toEqual(['error', 'second: The sum is 3.']);
	});
});

describe('the call a confirmation asks about', () => {
	it('waits for the person instead of being under way, and has what became of it after it', () => {
		const { feed } = opened(ownRecord('unfinished', [runs('npm test'), runs('npm run build')]));
		const items = () =>
			feed
				.current()
				.conversation.entries.flatMap((entry) => (entry.kind === 'turn' ? entry.items : []))
				.map((item) => (item.kind === 'tool' ? item.status : item.kind));
		feed.setInterface(inputBox({ busy: true }));
		expect(items()).toEqual(['running', 'running']);
		feed.setInterface(confirmation('npm test'));
		expect(items()).toEqual(['awaiting-approval']);
		feed.setInterface(confirmation('npm run\nbuild'));
		expect(items()).toEqual(['running', 'request', 'awaiting-approval']);
		feed.setInterface(inputBox({ busy: true }));
		expect(items()).toEqual(['running', 'request', 'running', 'request']);
	});

	it('is one the person declined, once, though agy records it as cancelled with its turn', async () => {
		const { answer, feed, terminal } = opened(ownRecord('unfinished', [runs('del notes')]));
		feed.setInterface(confirmation('del notes'));
		const requestId = feed.current().pending[0]?.id ?? '';
		void terminal.answer({ answers: [], command: null, note: null, optionId: '2', requestId });
		await answer(reply(CONFIRMED));
		feed.setInterface(inputBox());
		feed.show(ownRecord('interrupted', [{ ...runs('del notes'), status: 'interrupted' }]), 0);
		const [shownTurn] = feed.current().conversation.entries;
		expect(shownTurn).toMatchObject({ items: [{ status: 'denied' }] });
	});
});

describe('a change to a file the Agent asks to make', () => {
	const PATH = 'C:\\work\\notes.txt';
	/** What agy asks where it has room for the first two changed lines alone. */
	const asks = (
		rows: readonly string[],
		dialog: 'file-edit' | 'file-write',
	): LiveInterfaceReading => {
		const reading = confirmation('');
		if (reading.kind !== 'read' || reading.surface.kind !== 'dialog') throw new Error('No dialog.');
		return { ...reading, surface: { ...reading.surface, detail: rows, dialog, subject: [PATH] } };
	};
	const CUT = ['', '  1  -  one', '  1  +  uno', '  … 2 more lines (f for full diff)', ''];
	const changes = (diff: string, about: Partial<ConversationFileChange> = {}) =>
		underWay(diff, {
			action: 'edit',
			changes: [
				{
					added: 3,
					change: 'edited',
					diff: { kind: 'inline', text: diff },
					movedTo: null,
					path: 'C:/work/notes.txt',
					removed: 1,
					...about,
				},
			],
			toolName: 'edit_file',
		});
	const asked = (recorded: readonly ConversationToolStep[], reading: LiveInterfaceReading) => {
		const { feed } = opened(ownRecord('unfinished', recorded));
		feed.setInterface(reading);
		const [request] = feed.current().pending;
		if (request?.kind !== 'approval') return null;
		const { changes: onCard, subject } = request.approval;
		return [
			subject.kind,
			...onCard.map(({ diff, unshown }) => [diff?.kind === 'inline' && diff.text, unshown]),
		];
	};

	it('shows whole, as its call has it, and else says how much of it is missing', () => {
		const whole = '@@ -0,1 +0,3 @@\n-one\n+uno\n+dos\n+tres';
		const other = '@@ -0,1 +0,1 @@\n-two\n+dos';
		const screen = ['@@ -0,1 +0,1 @@\n-one\n+uno', 2];
		expect(asked([changes(whole)], asks(CUT, 'file-edit'))).toEqual(['edit', [whole, undefined]]);
		// The record lags behind the screen, and holds another call that changes the same file.
		expect(asked([changes(other)], asks(CUT, 'file-edit'))).toEqual(['edit', screen]);
		expect(asked([], asks(CUT, 'file-edit'))).toEqual(['edit', screen]);
	});

	it('is one to change the file where its call only adds to it, though the Agent asks to create it', () => {
		const added = '@@ -0,0 +0,1 @@\n+more';
		expect(asked([changes(added)], asks(['', '  1  +  more', ''], 'file-write'))).toEqual([
			'edit',
			[added, undefined],
		]);
	});

	it('stays as the screen drew it once that is all of it, since a card that changes takes no answer for a moment', () => {
		const reading = asks(['', '  1  +  more', ''], 'file-write');
		const recorded = changes('@@ -0,0 +1,1 @@\n+more', { change: 'created' });
		expect(asked([recorded], reading)).toEqual(asked([], reading));
	});
});

describe('what the Agent shows in the place of its input box', () => {
	it('counts as a screen nothing can read only once it lasts', async () => {
		const { feed } = opened();
		const unread = () => feed.current().agentScreenUnread;
		// The screen reads so for a moment while the Agent draws.
		feed.setInterface({ kind: 'unknown', request: false });
		await vi.advanceTimersByTimeAsync(100);
		feed.setInterface(inputBox());
		await vi.advanceTimersByTimeAsync(5000);
		expect(unread()).toBeNull();

		feed.setInterface({ kind: 'unknown', request: false });
		await vi.advanceTimersByTimeAsync(5000);
		expect(unread()?.kind).toBe('screen');
		feed.setInterface(inputBox());
		expect(unread()).toBeNull();
	});

	it('shows the page a command opened instead of the command, and the answer of one that opens none', async () => {
		const { answer, feed, send, sent } = opened();
		void send('/config');
		feed.setInterface(pageTitled('Settings'));
		await vi.advanceTimersByTimeAsync(5000);
		expect(feed.current().agentPage?.title).toBe('Settings');
		expect(sent()).toEqual([]);
		await answer(reply(CONFIRMED));
		expect(sent()).toEqual([]);

		feed.setInterface(inputBox());
		expect(feed.current().agentPage).toBeNull();
		void send('/copy');
		await answer(reply({ answer: 'Copied last response to clipboard.', kind: 'confirmed' }));
		expect(sent()).toEqual([['/copy', 'Copied last response to clipboard.']]);

		void send('/tasks');
		await vi.advanceTimersByTimeAsync(5000);
		await answer(reply({ kind: 'refused', reason: 'state-changed' }));
		expect(sent()).toHaveLength(1);
	});

	it('keeps to itself the pages Orchbee passes on its way to what the person asked', async () => {
		const { answer, feed, terminal } = opened();
		const title = () => feed.current().agentPage?.title;
		const stopping = terminal.stop();
		feed.setInterface(pageTitled('Tasks'));
		await vi.advanceTimersByTimeAsync(5000);
		expect(title()).toBeUndefined();

		// One that still shows once that is over is for the person after all.
		await answer(reply(CONFIRMED));
		await vi.advanceTimersByTimeAsync(5000);
		await stopping;
		expect(title()).toBe('Tasks');
	});
});

describe('a conversation the person goes back in', () => {
	const texts = ['one', 'two', 'three'];

	async function backToTwo() {
		const { answer, feed, send, terminal } = opened(record(texts));
		feed.setInterface(messageList(texts));
		void terminal.actOnPage({
			key: 'enter',
			kind: 'press',
			page: 'Rewind Conversation',
			row: { above: 0, text: 'two' },
		});
		await answer(reply(CONFIRMED));
		feed.setInterface(inputBox({ draft: { text: 'two' } }));
		await vi.advanceTimersByTimeAsync(0);
		await answer(reply(CONFIRMED));
		return { answer, feed, messages: () => shownMessages(feed.current().conversation), send };
	}

	it('leaves out at once what came after, and shows the next message once when the record has it too', async () => {
		const { answer, feed, messages, send } = await backToTwo();
		expect(messages()).toEqual(['one']);

		void send('another');
		await answer(reply(CONFIRMED));
		await vi.advanceTimersByTimeAsync(1000);
		expect(messages()).toEqual(['one', 'another']);
		feed.show(wentBack([...texts, 'another'], 1), 0);
		expect(messages()).toEqual(['one', 'another']);
	});

	it('shows the next message once where another window went back, which only the record tells', async () => {
		const { answer, feed, send } = opened(record(texts));
		void send('another');
		await answer(reply(CONFIRMED));
		await vi.advanceTimersByTimeAsync(1000);
		feed.show(wentBack([...texts, 'another'], 1), 0);
		expect(shownMessages(feed.current().conversation)).toEqual(['one', 'another']);
	});

	it('goes there from the message itself, through a list that shows only part and never shows here', async () => {
		const { act, answer, feed, terminal } = opened(record(texts));
		const { goBackTo } = terminal;
		if (goBackTo === null) throw new Error('The Session runs commands.');
		const gone = goBackTo('1', 'change');
		feed.setInterface(messageList(['three'], { first: 3, last: 4, total: 4 }));
		await answer(reply(CONFIRMED));
		feed.setInterface(messageList(texts));
		await answer(reply(CONFIRMED));
		expect(feed.current().agentPage).toBeNull();
		await answer(reply(CONFIRMED));
		feed.setInterface(inputBox({ draft: { text: 'two' } }));
		await vi.advanceTimersByTimeAsync(0);
		await answer(reply(CONFIRMED));
		await expect(gone).resolves.toEqual({ kind: 'done' });
		expect(feed.current().handedBack?.map(({ text }) => text)).toEqual(['two']);
		expect(act.mock.calls.map(([intent]) => intent)).toEqual([
			{ arguments: null, kind: 'command', name: 'rewind' },
			{ key: 'pgup', kind: 'press-key', page: 'Rewind Conversation', row: null },
			{
				key: 'enter',
				kind: 'press-key',
				page: 'Rewind Conversation',
				row: { above: 0, text: 'two' },
			},
			{ kind: 'clear-input' },
		]);
		expect(shownMessages(feed.current().conversation)).toEqual(['one']);
	});

	it('shows all of it again where the Agent’s record goes on without having gone back', async () => {
		const { feed, messages } = await backToTwo();
		feed.show(record([...texts, 'four']), 0);
		expect(messages()).toEqual([...texts, 'four']);
	});
});

describe('a text that comes back out of the Agent’s input box', () => {
	it('waits for the person’s own box, and goes into its draft where the conversation is gone', async () => {
		const { answer, draft, feed, send, terminal } = opened();
		const handed = () => feed.current().handedBack ?? [];
		void send('first');
		await answer(reply(CONFIRMED, ['left there']));
		expect(handed().map(({ text }) => text)).toEqual(['left there']);
		terminal.takeHandedBack(handed()[0]?.id ?? '');
		expect(handed()).toEqual([]);

		void send('second');
		await answer(reply(CONFIRMED, ['not taken yet']));
		void send('third');
		feed.dispose();
		await answer(reply(CONFIRMED, ['back too late']));
		expect(draft).toEqual(['not taken yet', 'back too late']);
	});
});

describe('the files the Agent wrote for the person to review', () => {
	const NAMES = ['a.md', 'b.md'] as const;

	function planOf(
		name: string,
		review: ConversationPlan['review'],
		{ asked: asks = true, id = name } = {},
	): ConversationPlan {
		return {
			asked: asks,
			id,
			kind: 'plan',
			name,
			path: `/brain/${name}`,
			review,
			text: { kind: 'inline', text: name },
			time: 1,
		};
	}

	/** An Agent that rests with both files to review, `reviews` of them by its screen's count. */
	function asked(
		reviews: number = NAMES.length,
		turns = [{ ...turn('0', 'plan it'), items: NAMES.map((name) => planOf(name, 'awaiting')) }],
	) {
		const conversation = opened({ ...record([]), entries: turns });
		conversation.feed.setInterface(inputBox({ reviews }));
		const cards = () =>
			conversation.feed
				.current()
				.pending.flatMap((request) =>
					request.kind === 'plan-review' ? [{ id: request.id, name: request.review.name }] : [],
				);
		return {
			...conversation,
			cards,
			decide: (name: string, optionId: 'approve' | 'reject', note: string | null = null) => {
				const card = cards().find((one) => one.name === name);
				if (card === undefined) throw new Error(`No card asks about ${name}.`);
				const { id: requestId } = card;
				return conversation.terminal.answer({
					answers: [],
					command: null,
					note,
					optionId,
					requestId,
				});
			},
			intents: () => conversation.act.mock.calls.map(([intent]) => intent),
			/** Where the person stands on each, as the conversation says. */
			stands: () =>
				conversation.feed
					.current()
					.conversation.entries.flatMap((entry) => (entry.kind === 'turn' ? entry.items : []))
					.map((item) => (item.kind === 'plan' ? item.review : item.kind)),
		};
	}

	it('sends what the person decided on them together, as the Agent asks once', async () => {
		const { act, answer, cards, decide, intents, stands } = asked();
		await decide('a.md', 'approve');
		expect(act).not.toHaveBeenCalled();
		expect(cards().map(({ name }) => name)).toEqual(['b.md']);
		expect(stands()).toEqual(['approved', 'awaiting']);

		const decided = decide('b.md', 'reject');
		expect(intents()).toEqual([
			{
				decisions: [
					{ approve: true, name: 'a.md' },
					{ approve: false, name: 'b.md' },
				],
				kind: 'review',
			},
		]);
		await answer(reply(CONFIRMED));
		expect(await decided).toEqual({ kind: 'done' });
		expect(cards()).toEqual([]);
		expect(stands()).toEqual(['approved', 'rejected']);
	});

	it('sends what is decided ahead of a message, which passes over the rest', async () => {
		const { answer, decide, intents, send } = asked();
		await decide('b.md', 'approve');
		void send('go on');
		await answer(reply(CONFIRMED));
		expect(intents()).toEqual([
			{ decisions: [{ approve: true, name: 'b.md' }], kind: 'review' },
			{ kind: 'send', text: 'go on' },
		]);
	});

	it('says what to change in a message, and asks again where the Agent took no decision', async () => {
		const { answer, cards, decide, intents } = asked();
		await decide('a.md', 'approve');
		const decided = decide('b.md', 'reject', 'Name it c.md.');
		await answer(reply({ kind: 'refused', reason: 'state-changed' }));
		expect(await decided).toEqual({ kind: 'refused', reason: 'state-changed' });
		expect(cards().map(({ name }) => name)).toEqual([...NAMES]);

		await decide('a.md', 'approve');
		void decide('b.md', 'reject', 'Name it c.md.');
		await answer(reply(CONFIRMED));
		expect(intents().slice(1)).toEqual([
			{ decisions: [{ approve: true, name: 'a.md' }], kind: 'review' },
			{ kind: 'send', text: 'b.md: Name it c.md.' },
		]);
	});

	it('asks about them again once the person goes back past the message that passed over them', async () => {
		const { answer, cards, stands, terminal } = asked(NAMES.length, [
			{
				...turn('0', 'plan it'),
				items: [
					planOf('a.md', null),
					planOf('b.md', 'superseded'),
					planOf('notes.md', null, { asked: false }),
				],
			},
			{ ...turn('1', 'go on'), items: [planOf('b.md', 'awaiting', { id: 'anew' })] },
		]);
		void terminal.goBackTo?.('1', 'stay');
		await answer(reply(CONFIRMED));
		expect(stands()).toEqual(['awaiting', 'awaiting', null]);
		expect(cards().map(({ name }) => name)).toEqual([...NAMES]);
	});

	it('asks nothing while the Agent works, or about files its record does not tell of', () => {
		const { cards, feed, stands } = asked(3);
		expect(cards()).toEqual([]);
		expect(feed.current().reviews).toBe(3);

		feed.setInterface(inputBox({ busy: true, reviews: NAMES.length }));
		expect(cards()).toEqual([]);
		expect(feed.current().reviews).toBe(0);
		expect(stands()).toEqual([null, null]);
		feed.setInterface(inputBox({ reviews: NAMES.length }));
		expect(cards().map(({ name }) => name)).toEqual([...NAMES]);
	});
});
