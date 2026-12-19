import { describe, expect, it, vi } from 'vitest';

import type {
	AgentConversation,
	AgentConversationSource,
	BackgroundTask,
} from '../../agent-conversation-model';
import type {
	LiveInterfaceAct,
	LiveInterfaceOutcome,
	LiveInterfaceReading,
} from '../agent-conversation-live-contract';
import { LiveRecordFeed } from '../LiveRecordFeed';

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

/** Antigravity CLI's input box, with a turn under way or not. */
function inputBox(busy: boolean): LiveInterfaceReading {
	return {
		kind: 'read',
		surface: {
			busy,
			draft: false,
			kind: 'main',
			mode: null,
			model: null,
			models: null,
			subagent: null,
		},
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
	const feed = new LiveRecordFeed(conversation, 0, 'idle', null, {
		clearInput: false,
		closePage: false,
		commands: false,
		sideQuestions: false,
		trust: false,
	});
	feed.setAgentStart(agentStartedAt);
	return feed.current().background.map(({ id }) => id);
}

describe('what a live conversation shows in the background', () => {
	it('drops what an earlier run of the Agent left going on, but the schedules Claude Code takes over', () => {
		expect(shown('antigravity', 20)).toEqual(['untimed', 'new command']);
		expect(shown('claude-code', 20)).toEqual(['old schedule', 'untimed', 'new command']);
		expect(shown('antigravity', null)).toHaveLength(4);
	});
});

describe('what a live conversation says the Agent does', () => {
	it('takes it from the Agent’s screen, and from the Session while that does not say', () => {
		const feed = new LiveRecordFeed(
			conversationWith('antigravity', []),
			0,
			'working',
			() => Promise.resolve({ kind: 'confirmed' }),
			{ clearInput: false, closePage: false, commands: false, sideQuestions: false, trust: false },
		);
		const state = () => feed.current().activity?.state;
		expect(state()).toBe('working');

		// A command left running in the background has the Session see it at work.
		feed.setInterface(inputBox(false));
		expect(state()).toBe('idle');

		feed.setInterface({ kind: 'unknown' });
		expect(state()).toBe('idle');
		feed.setActivity('waiting');
		expect(state()).toBe('waiting');

		feed.setInterface(inputBox(true));
		expect(state()).toBe('working');
		feed.setInterface({ kind: 'none' });
		expect(state()).toBe('waiting');
	});
});

describe('a screen of the Agent’s that the Session cannot read', () => {
	it('counts once it lasts, naming the command sent from the conversation that opened it', async () => {
		vi.useFakeTimers();
		try {
			const feed = new LiveRecordFeed(
				conversationWith('antigravity', []),
				0,
				'idle',
				() => Promise.resolve({ kind: 'confirmed' }),
				{ clearInput: false, closePage: false, commands: true, sideQuestions: false, trust: false },
			);
			feed.setInterface(inputBox(false));

			// The screen reads so for a moment while the Agent draws.
			feed.setInterface({ kind: 'unknown' });
			await vi.advanceTimersByTimeAsync(100);
			expect(feed.unreadScreen()).toBeNull();
			feed.setInterface(inputBox(false));
			await vi.advanceTimersByTimeAsync(5000);
			expect(feed.unreadScreen()).toBeNull();

			await feed.terminal?.send({
				attachments: [],
				localId: 'config',
				mode: null,
				text: '/config',
			});
			feed.setInterface({ kind: 'unknown' });
			await vi.advanceTimersByTimeAsync(2000);
			expect(feed.unreadScreen()).toMatchObject({ command: '/config' });
			feed.setInterface(inputBox(false));
			expect(feed.unreadScreen()).toBeNull();

			// One the Agent shows when no command of the person's just went in names none.
			await vi.advanceTimersByTimeAsync(60_000);
			feed.setInterface({ kind: 'unknown' });
			await vi.advanceTimersByTimeAsync(2000);
			expect(feed.unreadScreen()).toMatchObject({ command: null });
		} finally {
			vi.useRealTimers();
		}
	});

	it('shows the command it names as sent with no turn, and names none refused', async () => {
		vi.useFakeTimers();
		try {
			const outcomes: ((outcome: LiveInterfaceOutcome) => void)[] = [];
			const feed = new LiveRecordFeed(
				conversationWith('antigravity', []),
				0,
				'idle',
				() => new Promise<LiveInterfaceOutcome>((resolve) => outcomes.push(resolve)),
				{ clearInput: false, closePage: false, commands: true, sideQuestions: false, trust: false },
			);
			const sent = (text: string) =>
				feed
					.current()
					.conversation.entries.find(
						(entry) =>
							entry.kind === 'turn' &&
							entry.prompt?.text.kind === 'inline' &&
							entry.prompt.text.text === text,
					);
			const send = (text: string) =>
				void feed.terminal?.send({ attachments: [], localId: text, mode: null, text });
			feed.setInterface(inputBox(false));

			send('/hooks');
			feed.setInterface({ kind: 'unknown' });
			await vi.advanceTimersByTimeAsync(1000);
			expect(feed.unreadScreen()).toMatchObject({ command: '/hooks' });
			expect(sent('/hooks')).toMatchObject({ ending: 'completed', prompt: { sending: null } });
			// Whatever the Agent's screen could show of it, it stays so.
			outcomes[0]?.({ kind: 'unknown' });
			await vi.advanceTimersByTimeAsync(0);
			expect(sent('/hooks')).toMatchObject({ ending: 'completed', prompt: { sending: null } });

			feed.setInterface(inputBox(false));
			send('/tasks');
			feed.setInterface({ kind: 'unknown' });
			await vi.advanceTimersByTimeAsync(1000);
			expect(feed.unreadScreen()).toMatchObject({ command: '/tasks' });
			outcomes[1]?.({ kind: 'refused', reason: 'state-changed' });
			await vi.advanceTimersByTimeAsync(0);
			expect(feed.unreadScreen()).toMatchObject({ command: null });
			expect(sent('/tasks')).toBeUndefined();

			// A message that is no command is not taken as gone in by a screen that came after it.
			feed.setInterface(inputBox(false));
			send('hello');
			feed.setInterface({ kind: 'unknown' });
			await vi.advanceTimersByTimeAsync(1000);
			outcomes[2]?.({ kind: 'unknown' });
			await vi.advanceTimersByTimeAsync(0);
			expect(feed.unreadScreen()).toMatchObject({ command: null });
			expect(sent('hello')).toMatchObject({
				ending: null,
				prompt: { sending: { localId: 'hello' } },
			});
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('the Agent’s own list of its earlier conversations', () => {
	it('stays open through a screen the Session cannot read for a moment, until another one shows', () => {
		const feed = new LiveRecordFeed(
			conversationWith('antigravity', []),
			0,
			'idle',
			() => Promise.resolve({ kind: 'confirmed' }),
			{ clearInput: false, closePage: false, commands: false, sideQuestions: false, trust: false },
		);
		const open = () => feed.current().agentListOpen;
		const list: LiveInterfaceReading = { kind: 'read', surface: { kind: 'conversations' } };
		feed.setInterface(inputBox(false));
		expect(open()).toBe(false);
		feed.setInterface(list);
		expect(open()).toBe(true);

		feed.setInterface({ kind: 'unknown' });
		feed.setInterface({ kind: 'pending' });
		expect(open()).toBe(true);
		feed.setInterface(inputBox(false));
		expect(open()).toBe(false);

		feed.setInterface(list);
		feed.setInterface({ kind: 'none' });
		expect(open()).toBe(false);
	});

	it('leaves whether a turn runs to what the Session observes', () => {
		const feed = new LiveRecordFeed(
			conversationWith('antigravity', []),
			0,
			'idle',
			() => Promise.resolve({ kind: 'confirmed' }),
			{ clearInput: false, closePage: false, commands: false, sideQuestions: false, trust: false },
		);
		const state = () => feed.current().activity?.state;
		feed.setInterface(inputBox(true));
		expect(state()).toBe('working');

		feed.setInterface({ kind: 'read', surface: { kind: 'conversations' } });
		expect(state()).toBe('idle');
		feed.setActivity('working');
		expect(state()).toBe('working');
	});
});

describe('a page the Agent shows in its input box’s place', () => {
	function page(asking: boolean): LiveInterfaceReading {
		return { kind: 'read', surface: { asking, kind: 'page' } };
	}

	/** A feed whose acts end as the test settles them, in the order they went. */
	function feedWith(closePage: boolean) {
		const outcomes: ((outcome: LiveInterfaceOutcome) => void)[] = [];
		const act = vi.fn<LiveInterfaceAct>(
			() => new Promise<LiveInterfaceOutcome>((resolve) => outcomes.push(resolve)),
		);
		const feed = new LiveRecordFeed(conversationWith('antigravity', []), 0, 'idle', act, {
			clearInput: false,
			closePage,
			commands: false,
			sideQuestions: false,
			trust: false,
		});
		return { act, feed, outcomes };
	}

	it('closes from the conversation where it asks nothing, and says what came of a close', async () => {
		vi.useFakeTimers();
		try {
			const { act, feed, outcomes } = feedWith(true);
			const close = () => feed.unreadScreen()?.close;
			// One that asks about a subagent's call is answered with the key that would close it.
			feed.setInterface(page(true));
			await vi.advanceTimersByTimeAsync(1000);
			expect(close()).toBeNull();
			expect(feed.pageOpen()).toBe(false);
			expect(feed.current().agentPageOpen).toBe(false);

			feed.setInterface(page(false));
			expect(close()).toEqual({ kind: 'ready' });
			// It takes every key, so nothing goes to the input box until it closes.
			expect(feed.pageOpen()).toBe(true);
			expect(feed.current().agentPageOpen).toBe(true);
			feed.closeUnreadScreen();
			feed.closeUnreadScreen();
			expect(act.mock.calls).toEqual([[{ kind: 'close-page' }]]);
			expect(close()).toEqual({ kind: 'closing' });
			outcomes[0]?.({ kind: 'unknown' });
			await vi.advanceTimersByTimeAsync(0);
			expect(close()).toEqual({ kind: 'still-open' });

			feed.closeUnreadScreen();
			outcomes[1]?.({ kind: 'refused', reason: 'state-changed' });
			await vi.advanceTimersByTimeAsync(0);
			expect(close()).toEqual({ kind: 'refused', reason: 'state-changed' });

			feed.closeUnreadScreen();
			outcomes[2]?.({ kind: 'confirmed' });
			await vi.advanceTimersByTimeAsync(0);
			expect(feed.unreadScreen()).toBeNull();
			expect(feed.pageOpen()).toBe(false);
			expect(feed.current().agentPageOpen).toBe(false);
		} finally {
			vi.useRealTimers();
		}
	});

	it('shows nothing of a close whose page ended first, nor offers one the Session does not do', async () => {
		vi.useFakeTimers();
		try {
			const { feed, outcomes } = feedWith(true);
			feed.setInterface(page(false));
			// What the Session refuses meanwhile is for that page, before the line above shows it.
			expect(feed.pageOpen()).toBe(true);
			await vi.advanceTimersByTimeAsync(1000);
			feed.closeUnreadScreen();
			feed.setInterface(inputBox(false));
			feed.setInterface(page(false));
			await vi.advanceTimersByTimeAsync(1000);
			outcomes[0]?.({ kind: 'refused', reason: 'state-changed' });
			await vi.advanceTimersByTimeAsync(0);
			expect(feed.unreadScreen()?.close).toEqual({ kind: 'ready' });

			const elsewhere = feedWith(false).feed;
			elsewhere.setInterface(page(false));
			await vi.advanceTimersByTimeAsync(1000);
			expect(elsewhere.unreadScreen()).toMatchObject({ close: null });
			expect(elsewhere.pageOpen()).toBe(false);
		} finally {
			vi.useRealTimers();
		}
	});
});
