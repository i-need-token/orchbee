import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
	AgentConversation,
	AgentConversationSource,
	BackgroundTask,
	ConversationSeparator,
} from '../../agent-conversation-model';
import type {
	LiveInterfaceAct,
	LiveInterfaceReading,
	LiveInterfaceReply,
} from '../live-interface-contract';
import { LiveRecordFeed } from '../LiveRecordFeed';
import { record, shownMessages, turn } from './live-record-harness';
import { CONFIRMED, inputBox, pageTitled, reply } from './live-screen-harness';

const TAKES = { commands: true, trust: false };

function conversationWith(
	source: AgentConversationSource,
	background: readonly BackgroundTask[],
): AgentConversation {
	return {
		background,
		entries: [],
		id: 'conversation',
		parent: null,
		pullRequest: null,
		source,
		title: null,
		truncatedStart: false,
		workspace: null,
	};
}

function task(id: string, kind: BackgroundTask['kind'], startedAt: number | null): BackgroundTask {
	return {
		canStop: false,
		conversation: null,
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
		act: null,
		handBack: () => undefined,
		inAgentBox: null,
		noteRewind: () => undefined,
		rewinds: [],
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
		act,
		handBack: (text) => draft.push(text),
		inAgentBox: null,
		noteRewind: () => undefined,
		rewinds: [],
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

/** Antigravity CLI's list of the messages the conversation can go back to, which are `texts`. */
function messageList(texts: readonly string[]): LiveInterfaceReading {
	const reading = pageTitled('Rewind Conversation');
	if (reading.kind !== 'read' || reading.surface.kind !== 'page') return reading;
	const rows = [...texts, '(current)'].map((text) => ({
		checked: null,
		kind: 'choice' as const,
		marked: text === '(current)',
		nested: false,
		text,
		value: null,
	}));
	return {
		...reading,
		surface: { ...reading.surface, page: { ...reading.surface.page, rows } },
	};
}

/** `texts` as a conversation that went back to the message at `to` before the last of them went. */
function wentBack(texts: readonly string[], to: number): AgentConversation {
	const whole = record(texts);
	const turns = texts.slice(to, -1).map((text, index) => turn(String(to + index), text));
	const separator: ConversationSeparator = {
		compaction: null,
		id: 'rewind',
		kind: 'separator',
		separator: 'rewind',
		settings: [],
		time: null,
		turns,
	};
	return {
		...whole,
		entries: [...whole.entries.slice(0, to), separator, ...whole.entries.slice(-1)],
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
});

describe('what a live conversation says the Agent does', () => {
	it('takes it from the Agent’s screen, and from the Session while that does not say', () => {
		const { feed } = opened();
		const state = () => feed.current().activity?.state;
		// A command left running in the background has the Session see it at work.
		feed.setActivity('working');
		expect(state()).toBe('idle');

		feed.setInterface({ kind: 'unknown' });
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

		feed.setInterface(inputBox({ busy: true }));
		feed.setInterface({ kind: 'none' });
		expect(state()).toBe('idle');
	});
});

describe('what the Agent shows in the place of its input box', () => {
	it('counts as a screen nothing can read only once it lasts', async () => {
		const { feed } = opened();
		const unread = () => feed.current().agentScreenUnread;
		// The screen reads so for a moment while the Agent draws.
		feed.setInterface({ kind: 'unknown' });
		await vi.advanceTimersByTimeAsync(100);
		feed.setInterface(inputBox());
		await vi.advanceTimersByTimeAsync(5000);
		expect(unread()).toBe(false);

		feed.setInterface({ kind: 'unknown' });
		await vi.advanceTimersByTimeAsync(5000);
		expect(unread()).toBe(true);
		feed.setInterface(inputBox());
		expect(unread()).toBe(false);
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
