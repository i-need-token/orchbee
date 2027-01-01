import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
	AgentConversationLiveModule,
	LiveConversation,
	LiveConversationActivity,
	LiveConversationFeed,
	LiveFirstMessage,
	LiveInterfaceAct,
	LiveInterfaceReading,
	LiveKeptCommand,
	LiveKeptConversation,
	LiveRecordReader,
} from '../../../agent-conversation-live';
import type {
	ConversationUnsentDraft,
	ConversationViewMemory,
} from '../../../agent-conversation-view';
import type {
	WorkbenchAgentConversations,
	WorkbenchAgentConversationState,
	WorkbenchConversationName,
	WorkbenchConversationPresence,
} from '../../types/workbench-agent-conversations';
import type { WorkbenchAuthority } from '../../types/workbench-authority';
import { WorkbenchConversationSessions } from '../WorkbenchConversationSessions';

/** Whether the person is on the way to another conversation from the one that shows, and its acts. */
const person = vi.hoisted((): { act: LiveInterfaceAct | null; leaving: boolean } => ({
	act: null,
	leaving: false,
}));
/** What the Agent's own input box holds. */
const agentBox = vi.hoisted((): { text: string | null } => ({ text: null }));
/** Whether the record of the next conversation is only being read, what has it read, and what shows then. */
const reads = vi.hoisted((): { first: LiveFirstMessage[]; read: () => void; reading: boolean } => ({
	first: [],
	read: () => undefined,
	reading: false,
}));
/** The folders the conversations opened so far name their files from. */
const folders = vi.hoisted((): (string | null)[] => []);
/** What the conversation shows its Agent doing, the last of all it was told. */
const activity = vi.hoisted((): { shown: LiveConversationActivity | null } => ({ shown: null }));
/** The commands run in the conversation that shows, which it gives the window as it closes. */
const ran = vi.hoisted((): { commands: readonly LiveKeptCommand[] } => ({ commands: [] }));
/** What says that a message waiting in the conversation for its Agent went; null while none waits. */
const waiting = vi.hoisted((): { went: Promise<unknown> | null } => ({ went: null }));
/** What the window is given to keep of a conversation as it ends, and what each opened from. */
const keeps = vi.hoisted(
	(): { gives: LiveKeptConversation | null; opened: (LiveKeptConversation | null)[] } => ({
		gives: null,
		opened: [],
	}),
);
/** The records' reader, which reads nothing here. */
const reader = vi.hoisted(
	(): LiveRecordReader => ({
		dispose: () => undefined,
		share: () => {
			throw new Error('Nothing here reads a record.');
		},
		start: () => undefined,
	}),
);

vi.mock('../../../agent-conversation-live', () => ({
	loadAgentConversationLive: (): Promise<
		Pick<AgentConversationLiveModule, 'openLiveConversation' | 'openRecordReader'>
	> =>
		Promise.resolve({
			openRecordReader: () => reader,
			openLiveConversation: ({
				act,
				activity: first,
				commands,
				context,
				kept,
				noteCommands,
			}): LiveConversation => {
				keeps.opened.push(kept);
				activity.shown = first;
				person.act = act;
				ran.commands = commands;
				folders.push(context.workspace);
				const agentDraft = agentBox.text === null ? null : { text: agentBox.text };
				const feed = { current: () => ({ agentDraft }) } as LiveConversationFeed;
				const reading = { feed, kind: 'shown' } as const;
				return {
					agentDraft: () => agentDraft,
					dispose: () => noteCommands(ran.commands),
					getSnapshot: () => (reads.reading ? { kind: 'opening' } : reading),
					kept: () => keeps.gives,
					leaving: () => person.leaving,
					opened: null,
					readContent: () => Promise.resolve({ kind: 'unreadable' }),
					reader,
					sending: () => waiting.went,
					setActivity: (next) => {
						activity.shown = next;
					},
					setInterface: () => undefined,
					setOpened: () => undefined,
					showFirst: (messages) => reads.first.push(...messages),
					subscribe: (listener) => {
						reads.read = listener;
						return () => undefined;
					},
					update: () => undefined,
				};
			},
		}),
}));

const TERMINAL = 'terminal' as TerminalPresentationId;
const EMPTY: WorkbenchAgentConversationState = { kind: 'absent', reason: 'not-started' };
const DELETED: WorkbenchAgentConversationState = { kind: 'absent', reason: 'deleted' };
const EXITED: WorkbenchAgentConversationState = { kind: 'absent', reason: 'no-agent' };
/** The Agent's screen with its input box, whose text the conversation reads. */
const INPUT_BOX: LiveInterfaceReading = {
	kind: 'read',
	surface: {
		atWork: null,
		busy: false,
		compactsAt: null,
		draft: null,
		ended: null,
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

/** The Agent asks whether to trust its folder before it opens a conversation. */
const TRUST: LiveInterfaceReading = {
	kind: 'read',
	surface: { kind: 'trust', options: [], subject: [] },
};

/** The Agent signs in by itself, with nothing for the person to do. */
const SIGNING_IN: LiveInterfaceReading = {
	kind: 'read',
	surface: {
		kind: 'page',
		page: {
			actions: [],
			ask: null,
			closable: false,
			field: null,
			form: [],
			note: null,
			rows: [],
			tabs: [],
			title: 'Signing in...',
			window: null,
		},
	},
};

type Act = NonNullable<WorkbenchAuthority['actOnAgentInterface']>;

/** Words of the person's own that stand for none of the Agent's box. */
function typed(text: string): ConversationUnsentDraft {
	return { over: null, text };
}

function located(
	conversationId: string,
	agent: WorkbenchConversationPresence = 'here',
): WorkbenchAgentConversationState {
	return {
		agent,
		alsoOpenIn: null,
		conversationId,
		forkedFrom: null,
		kind: 'located',
		provider: 'antigravity',
		record: null,
		unreadable: false,
	};
}

/**
 * A terminal whose Agent is in the conversation `goTo` names last, and the Panel that shows it, where
 * the window does not know its folder and `readWorkspace` asks the Session for it.
 */
async function shownIn(
	start: WorkbenchAgentConversationState,
	readWorkspace?: () => Promise<string | null>,
	/** What a window before this one kept of the terminal's Agent. */
	kept?: WorkbenchConversationName,
) {
	let state = start;
	let changed = (): void => undefined;
	const asked: (WorkbenchConversationName | null)[] = [];
	/** What the Session is asked to follow and read for the window now. */
	const running = new Set<'record' | 'screen'>();
	let machineAway = false;
	const reach = { isAway: () => machineAway, reads: () => true };
	const reachListeners = new Set<() => void>();
	const conversations: WorkbenchAgentConversations = {
		getReach: () => reach,
		subscribeReach: (listener) => {
			reachListeners.add(listener);
			return () => reachListeners.delete(listener);
		},
		follow: (_terminal, _subagent, last) => {
			asked.push(last);
			running.add('record');
			return {
				close: () => running.delete('record'),
				getSnapshot: () => state,
				subscribe: (listener) => {
					changed = listener;
					return () => undefined;
				},
			};
		},
	};
	let screen = INPUT_BOX;
	const keepConversation =
		vi.fn<(terminal: string, agent: string, conversationId: string | null) => void>();
	const leaveConversation = vi.fn<(terminal: string) => void>();
	const panels = new Map(
		kept === undefined
			? []
			: [
					[
						TERMINAL,
						{
							agent: kept.provider,
							conversationId: kept.conversationId,
							view: 'conversation',
						},
					] as const,
				],
	);
	const act = vi.fn<Act>(() =>
		Promise.resolve({ displaced: [], outcome: { answer: null, kind: 'confirmed' } }),
	);
	const sessions = new WorkbenchConversationSessions(
		conversations,
		act,
		{
			watch: () => {
				running.add('screen');
				return {
					close: () => running.delete('screen'),
					getSnapshot: () => screen,
					getStart: () => null,
					subscribe: () => () => undefined,
				};
			},
		},
		undefined,
		{ exitedAtStart: () => undefined, leaveConversation, records: { keepConversation, panels } },
	);
	const hold = (does: LiveConversationActivity = 'idle') =>
		sessions.hold(TERMINAL, {
			activity: does,
			provider: 'antigravity',
			readWorkspace,
			workspace: null,
		});
	let held = hold();
	await vi.waitFor(() => {
		if (held.getSnapshot().kind !== 'shown') throw new Error('The conversation does not show yet.');
	});
	const shown = () => {
		const snapshot = held.getSnapshot();
		if (snapshot.kind !== 'shown') throw new Error(`The conversation is ${snapshot.kind}.`);
		return snapshot;
	};
	return {
		act,
		/** The conversations the window named to the Session as those the Agent was in last. */
		asked,
		goTo: (next: WorkbenchAgentConversationState, how: 'from here' | 'in the terminal') => {
			person.leaving = how === 'from here';
			state = next;
			changed();
			person.leaving = false;
		},
		/** What the person typed on the page the terminal's Agent started from. */
		handDraft: (text: string) => sessions.handDraft(TERMINAL, text),
		keepConversation,
		/** The Agent is gone, and its Panel shows the terminal. */
		over: () => sessions.over(TERMINAL),
		/** What a view that takes the conversation over shows first. */
		peek: () => sessions.peek(TERMINAL),
		/** The terminals that their Panels have stand beneath the conversations. */
		readied: sessions.readied,
		/** The Panel no longer shows the conversation, as the person switched it to the terminal or not. */
		release: (how: 'to the terminal' | 'as its Tab closes') => {
			sessions.switched(TERMINAL, how === 'to the terminal');
			held.release();
		},
		/** The Panel shows the terminal for a while, and then the conversation again. */
		reopen: async () => {
			held.release();
			await Promise.resolve();
			held = hold();
		},
		/** The terminals that stand by now are those `stands` says. */
		retain: (stands: () => boolean) => sessions.retain(stands),
		running,
		/** The machine the terminal runs on goes out of reach, or is back. */
		setMachineAway: (away: boolean) => {
			machineAway = away;
			for (const listener of reachListeners) listener();
		},
		/** What the Agent's screen shows from now on, which the Session's next answer reads. */
		setScreen: (next: LiveInterfaceReading) => {
			screen = next;
		},
		showFirst: (messages: readonly LiveFirstMessage[]) => sessions.showFirst(TERMINAL, messages),
		show: (does?: LiveConversationActivity) => {
			held = hold(does);
		},
		shown,
		/** What the Panel shows, where it shows no conversation too. */
		snapshot: () => held.getSnapshot(),
		/** Another view takes the conversation over from the Panel's in the same moment. */
		takeOver: () => {
			held.release();
			held = hold();
		},
	};
}

describe('a conversation whose machine goes out of reach', () => {
	it('stands as it was read, whatever its Agent did, and goes on by itself once that is back', async () => {
		const { goTo, setMachineAway, shown } = await shownIn(located('first'));
		const { conversation } = shown();
		setMachineAway(true);
		expect([shown().conversation, activity.shown]).toEqual([conversation, 'disconnected']);
		setMachineAway(false);
		expect(activity.shown).toBe('idle');

		goTo(located('first', 'left'), 'in the terminal');
		expect(activity.shown).toBe('ended');
		setMachineAway(true);
		expect([shown().conversation, activity.shown]).toEqual([conversation, 'disconnected']);
		setMachineAway(false);
		expect(activity.shown).toBe('ended');
	});
});

describe('what the person typed in a conversation and has not sent', () => {
	it('goes along where they go to another conversation, with what their input box writes as it leaves', async () => {
		const { goTo, reopen, shown } = await shownIn(located('first'));
		const { draft } = shown();
		draft.write(typed('half a'));

		goTo(EMPTY, 'from here');
		// The view of the first conversation goes after its place is taken, and writes its last words then.
		draft.write(typed('half a thought'));
		expect(shown().draft.read().text).toBe('half a thought');
		await reopen();
		expect(shown().draft.read().text).toBe('half a thought');

		goTo(located('first'), 'from here');
		expect(shown().draft.read().text).toBe('half a thought');
		goTo(EMPTY, 'in the terminal');
		expect(shown().draft.read().text).toBe('');
	});

	it('stays with its conversation where the Agent went from its terminal, and joins what it comes to', async () => {
		const { goTo, shown } = await shownIn(located('first'));
		shown().draft.write(typed('for the first'));
		goTo(located('second'), 'in the terminal');
		expect(shown().draft.read().text).toBe('');
		shown().draft.write(typed('for the second'));

		goTo(located('first'), 'from here');

		expect(shown().draft.read().text).toBe('for the first\n\nfor the second');
		goTo(located('second'), 'in the terminal');
		expect(shown().draft.read().text).toBe('');
	});

	it('is for the conversation that opens to send where they sent it meanwhile, unless that one held words', async () => {
		const { goTo, shown } = await shownIn(located('first'));
		shown().draft.write({ ...typed('go'), sends: true });
		expect(shown().draft.read()).toEqual(typed('go'));
		goTo(located('second'), 'from here');
		expect(shown().draft.read()).toEqual({ ...typed('go'), sends: true });

		shown().draft.write(typed('half a thought'));
		goTo(located('first'), 'in the terminal');
		shown().draft.write({ ...typed('and this'), sends: true });
		goTo(located('second'), 'from here');
		expect(shown().draft.read()).toEqual(typed('half a thought\n\nand this'));
	});

	it('goes on in the conversation its first message starts, then with what they typed as it started', async () => {
		const { goTo, handDraft, shown } = await shownIn(EMPTY);
		const { conversation, draft } = shown();
		goTo(located('first'), 'in the terminal');
		expect(shown().conversation).toBe(conversation);
		draft.write(typed('and then'));
		goTo(located('second'), 'in the terminal');
		goTo(located('first'), 'in the terminal');
		expect(shown().draft.read().text).toBe('and then');
		// What they typed on the page the Agent started from goes after it, for the box that shows next.
		handDraft('and the tax line');
		expect(shown().draft.read().text).toBe('and then\n\nand the tax line');
	});

	it.each([
		['their own words', null, typed('mine'), { kind: 'draft', text: 'mine' }],
		[
			'words changed there',
			'theirs',
			{ over: 'theirs', text: 'mine' },
			{ kind: 'draft', text: 'mine' },
		],
		['words after unseen ones', 'unseen', typed('mine'), { kind: 'draft', text: 'unseen\n\nmine' }],
		['words dropped there', 'theirs', { over: 'theirs', text: '' }, { kind: 'clear-input' }],
		['nothing, over unseen ones', 'unseen', typed(''), null],
	])(
		'goes into the Agent’s own box as they go to its terminal: %s',
		async (_, held, draft, intent) => {
			agentBox.text = held;
			const { act, release, shown } = await shownIn(located('first'));
			agentBox.text = null;
			shown().draft.write(draft);

			release('to the terminal');
			await Promise.resolve();

			expect(act.mock.calls.map(([, given]) => given)).toEqual(intent === null ? [] : [intent]);
		},
	);

	it('is here again where it did not get into the Agent’s box, with what had to leave that unseen', async () => {
		const { act, release, show, shown } = await shownIn(located('first'));
		act.mockResolvedValue({
			displaced: ['typed on another device'],
			outcome: { kind: 'refused', reason: 'person-typed' },
		});
		shown().draft.write(typed('mine'));

		release('as its Tab closes');
		await Promise.resolve();
		expect(act).not.toHaveBeenCalled();
		show();
		release('to the terminal');
		await vi.waitFor(() => expect(act).toHaveBeenCalledOnce());
		await Promise.resolve();
		show();

		expect(shown().draft.read().text).toBe('typed on another device\n\nmine');
	});
});

describe('the conversation before an empty one', () => {
	it('is the last one seen in the terminal, also after the Panel showed the terminal for a while', async () => {
		const { goTo, reopen, shown } = await shownIn(located('first'));
		expect(shown().previous).toBeNull();
		goTo(EMPTY, 'in the terminal');
		expect(shown().previous).toBe('first');
		await reopen();
		expect(shown().previous).toBe('first');
		goTo(located('second'), 'in the terminal');
		expect(shown().previous).toBeNull();
	});

	it('is none that was deleted, and what the person typed there goes on in the empty one', async () => {
		const { act, goTo, shown } = await shownIn(located('first'));
		shown().draft.write(typed('mine'));
		goTo(DELETED, 'in the terminal');
		expect(shown().previous).toBeNull();
		expect(shown().draft.read().text).toBe('mine');

		// One deleted since the Agent left it is told as the person goes back there.
		goTo(located('second'), 'in the terminal');
		goTo(EMPTY, 'in the terminal');
		expect(shown().previous).toBe('second');
		act.mockResolvedValue({ displaced: [], outcome: { kind: 'refused', reason: 'no-effect' } });
		await person.act?.({ conversationId: 'second', kind: 'resume' }, []);
		expect(shown().previous).toBeNull();
	});
});

describe('what an Agent took as it started', () => {
	it('goes to its conversation once that shows, though its record is still being read', async () => {
		const message = { answer: null, error: 'No way through.', sentAt: 1, text: 'one' };
		const { goTo, showFirst } = await shownIn(EMPTY);
		reads.reading = true;
		goTo(located('one'), 'from here');
		showFirst([message]);
		expect(reads.first).toEqual([]);
		reads.reading = false;
		reads.read();
		expect(reads.first).toEqual([message]);
	});
});

describe('the commands run in a conversation, whose output no record holds', () => {
	const COMMAND: LiveKeptCommand = {
		after: 0,
		anchor: null,
		answer: null,
		byWords: true,
		deliveredAt: 1,
		failure: null,
		key: 'ls',
		kind: 'shell',
		localId: 'ls',
		place: 'turn',
		queue: null,
		recorded: false,
		returns: false,
		run: { hidden: 0, output: 'a.txt', state: 'ended' },
		seen: null,
		sending: false,
		sentAt: 1,
		shows: true,
		text: '!ls',
		typing: false,
		worked: false,
	};

	it('show again with it, also where its first message started it, and in no other', async () => {
		const panel = await shownIn(EMPTY);
		ran.commands = [COMMAND];
		await panel.reopen();
		expect(ran.commands).toEqual([COMMAND]);
		panel.goTo(located('one'), 'in the terminal');
		await panel.reopen();
		expect(ran.commands).toEqual([COMMAND]);
		panel.goTo(EMPTY, 'from here');
		expect(ran.commands).toEqual([]);
		panel.goTo(located('one'), 'from here');
		expect(ran.commands).toEqual([COMMAND]);
	});

	it('are none of the next Agent’s there, where the one before had no record of its conversation', async () => {
		// The Panel may have shown the terminal by then, or shows it only once the Agent is gone.
		for (const closed of [true, false]) {
			const { over, release, show, shown } = await shownIn(EMPTY);
			ran.commands = [COMMAND, { ...COMMAND, returns: true, run: null, text: 'mine' }];
			if (closed) release('to the terminal');
			await Promise.resolve();
			over();
			if (!closed) release('to the terminal');
			await Promise.resolve();
			show();
			expect(ran.commands).toEqual([]);
			// The person sends what nothing told the end of again.
			expect(shown().draft.read().text).toBe('mine');
		}
	});

	it('stay with the conversation its Agent recorded once the Panel showed the terminal', async () => {
		const mine = { ...COMMAND, returns: true, run: null, text: 'mine' };
		const { goTo, over, release, running, show, shown } = await shownIn(EMPTY);
		ran.commands = [mine];
		release('to the terminal');
		await Promise.resolve();
		expect([...running]).toEqual(['record']);
		goTo(located('one'), 'in the terminal');
		expect([...running]).toEqual([]);
		over();
		goTo(EMPTY, 'in the terminal');
		show();
		expect(ran.commands).toEqual([]);
		expect(shown().draft.read().text).toBe('');
		goTo(located('one'), 'from here');
		expect(ran.commands).toEqual([mine]);
	});

	it('come back where its Agent went without a record, though the Session names an earlier one then', async () => {
		const last = { conversationId: 'earlier', provider: 'antigravity' } as const;
		for (const then of [EXITED, located('earlier', 'left')]) {
			const { goTo, over, release, running, show, shown } = await shownIn(EMPTY, undefined, last);
			ran.commands = [{ ...COMMAND, returns: true, run: null, text: 'mine' }];
			release('to the terminal');
			await Promise.resolve();
			goTo(then, 'in the terminal');
			expect([...running]).toEqual([]);
			over();
			goTo(EMPTY, 'in the terminal');
			show();
			expect(shown().draft.read().text).toBe('mine');
		}
	});

	it('come back where its Agent went back to one that had shown there, without a record of its own', async () => {
		const { goTo, over, release, show, shown } = await shownIn(located('earlier'));
		// Its view asks for what the last one remembered, as every view does.
		shown().keep.remembered(() => ({}) as ConversationViewMemory);
		goTo(EMPTY, 'in the terminal');
		ran.commands = [{ ...COMMAND, returns: true, run: null, text: 'mine' }];
		release('to the terminal');
		await Promise.resolve();
		goTo(located('earlier'), 'in the terminal');
		over();
		goTo(EMPTY, 'in the terminal');
		show();
		expect(shown().draft.read().text).toBe('mine');
	});

	it('are forgotten with one that was deleted', async () => {
		const panel = await shownIn(located('one'));
		ran.commands = [COMMAND];
		panel.goTo(DELETED, 'from here');
		expect(ran.commands).toEqual([]);
		panel.goTo(located('one'), 'from here');
		expect(ran.commands).toEqual([]);
	});
});

describe('a conversation whose terminal the window never showed', () => {
	it('names its files from where the Session says the terminal stands, and opens without that too', async () => {
		await shownIn(EMPTY, () => Promise.resolve('C:\\work\\demo'));
		expect(folders.at(-1)).toBe('C:\\work\\demo');
		await shownIn(EMPTY, () => Promise.reject(new Error('The Session does not answer.')));
		expect(folders.at(-1)).toBeNull();
	});
});

describe('a conversation one view takes over from another', () => {
	it('goes on as it stands where the other lets it go in the same moment, and ends with the last view', async () => {
		const { peek, release, shown, takeOver } = await shownIn(EMPTY);
		const before = shown();
		expect(peek()).toBe(before);
		takeOver();
		await Promise.resolve();
		expect(shown()).toBe(before);

		release('as its Tab closes');
		await Promise.resolve();
		expect(peek()).toBeNull();
	});

	it('outlives the last view for a message that waits for its Agent, until that went', async () => {
		const { peek, release, shown } = await shownIn(EMPTY);
		const before = shown();
		let went = (): void => undefined;
		waiting.went = new Promise<void>((resolve) => {
			went = resolve;
		});
		release('as its Tab closes');
		await Promise.resolve();
		expect(peek()).toBe(before);

		waiting.went = null;
		went();
		await vi.waitFor(() => expect(peek()).toBeNull());
	});
});

describe('a conversation that shows no more', () => {
	const KEPT: LiveKeptConversation = { length: 1 };
	const LOCATING: WorkbenchAgentConversationState = { kind: 'locating' };
	afterEach(() => {
		keeps.gives = null;
	});

	it('has nothing run for it, and shows again as it was before the Session says where the Agent is', async () => {
		const { goTo, release, running, show, shown } = await shownIn(located('first'));
		expect([...running]).toEqual(['record', 'screen']);
		keeps.gives = KEPT;
		release('as its Tab closes');
		await Promise.resolve();
		expect([...running]).toEqual([]);

		goTo(LOCATING, 'in the terminal');
		show();
		const { conversation } = shown();
		expect(keeps.opened.at(-1)).toBe(KEPT);
		goTo(located('first'), 'in the terminal');
		expect(shown().conversation).toBe(conversation);
	});

	it('gives way to the one its Agent is in by then, of which nothing was kept', async () => {
		const { goTo, reopen, shown } = await shownIn(located('first'));
		keeps.gives = KEPT;
		goTo(LOCATING, 'in the terminal');
		await reopen();
		const { conversation } = shown();
		goTo(located('second'), 'in the terminal');
		expect(shown().conversation).not.toBe(conversation);
		expect(keeps.opened.at(-1)).toBeNull();
	});

	it.each(['before', 'after'])('goes with a terminal that closes %s it does', async (closes) => {
		const { goTo, release, retain, show, snapshot } = await shownIn(located('first'));
		keeps.gives = KEPT;
		if (closes === 'before') retain(() => false);
		release('as its Tab closes');
		await Promise.resolve();
		if (closes === 'after') retain(() => false);
		goTo(LOCATING, 'in the terminal');
		show();
		expect(snapshot().kind).toBe('locating');
	});
});

describe('the conversation of an Agent this window never saw in it', () => {
	const KEPT = { conversationId: 'first', provider: 'antigravity' } as const;

	it.each([
		['comes back to it', 'returning', 'opening'],
		['exited', 'left', 'ended'],
	] as const)(
		'shows by the name an earlier window kept where the Agent %s, and goes on with it',
		async (_, agent, shows) => {
			const { asked, goTo, shown } = await shownIn(located('first', agent), undefined, KEPT);
			const { conversation } = shown();
			expect(asked).toEqual([KEPT]);
			expect(activity.shown).toBe(shows);

			goTo(located('first'), 'in the terminal');
			expect(shown().conversation).toBe(conversation);
			expect(activity.shown).toBe('idle');
		},
	);

	it('has the person answer what an Agent that comes back asks, and talk to it once its box stands', async () => {
		const { goTo, setScreen } = await shownIn(located('first', 'returning'), undefined, KEPT);
		setScreen(TRUST);
		goTo(located('first', 'returning'), 'in the terminal');
		expect(activity.shown).toBe('idle');

		vi.useFakeTimers();
		try {
			setScreen(INPUT_BOX);
			goTo(located('first', 'returning'), 'in the terminal');
			expect(activity.shown).toBe('opening');

			// The Session has not seen it in the conversation, and may never.
			vi.advanceTimersByTime(5_000);
			expect(activity.shown).toBe('idle');
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('the conversation of an Agent that exited', () => {
	it('stays with what the person typed, and goes on once the Agent is in it again', async () => {
		const { act, goTo, shown } = await shownIn(located('first'));
		const before = shown();
		goTo(EXITED, 'in the terminal');
		expect(shown()).toBe(before);
		before.draft.write(typed('mine'));

		const opened = before.reopening?.here();
		expect(act.mock.calls.map(([, given]) => given)).toEqual([
			{ conversationId: 'first', kind: 'reopen', provider: 'antigravity' },
		]);
		// It is up before it is in the conversation, which is no other conversation to show meanwhile.
		goTo(EMPTY, 'in the terminal');
		expect(shown()).toBe(before);
		goTo(located('first'), 'in the terminal');

		await expect(opened).resolves.toEqual({ kind: 'done' });
		expect(shown()).toBe(before);
		expect(shown().draft.read().text).toBe('mine');
	});

	it.each(['here', 'returning'] as const)(
		'has it start on while it signs in by itself, unless that takes long, with the Agent %s',
		async (agent) => {
			const { goTo, setScreen } = await shownIn(located('first'));
			goTo(EXITED, 'in the terminal');
			vi.useFakeTimers();
			try {
				setScreen(SIGNING_IN);
				goTo(located('first', agent), 'in the terminal');
				vi.advanceTimersByTime(1_000);
				expect(activity.shown).toBe('opening');

				vi.advanceTimersByTime(10_000);
				expect(activity.shown).toBe('idle');
			} finally {
				vi.useRealTimers();
			}
		},
	);

	it('says nothing of an exit the person asked for, unless its Panel stays with it all the same', async () => {
		const { goTo, shown } = await shownIn(located('first'));
		const before = shown();
		await person.act?.({ again: true, kind: 'control-c' }, []);
		vi.useFakeTimers();
		try {
			goTo(EXITED, 'in the terminal');
			expect(shown()).toBe(before);
			expect(activity.shown).toBe('idle');

			vi.advanceTimersByTime(5_000);
			expect(activity.shown).toBe('ended');
		} finally {
			vi.useRealTimers();
		}
	});

	it('exits as the person asks only once its terminal has the size of its Panel, or that takes long', async () => {
		const { act, readied } = await shownIn(located('first'));
		vi.useFakeTimers();
		try {
			void person.act?.({ again: true, kind: 'control-c' }, []);
			await vi.advanceTimersByTimeAsync(100);
			expect(readied.stands(TERMINAL)).toBe(true);
			expect(act).not.toHaveBeenCalled();
			readied.isReady(TERMINAL);
			await vi.advanceTimersByTimeAsync(0);
			expect(act).toHaveBeenCalledOnce();

			await person.act?.({ kind: 'disarm-exit' }, []);
			expect(readied.stands(TERMINAL)).toBe(false);
			void person.act?.({ again: true, kind: 'control-c' }, []);
			await vi.advanceTimersByTimeAsync(1_000);
			expect(act).toHaveBeenCalledTimes(3);
		} finally {
			vi.useRealTimers();
		}
	});

	it('leaves nothing for the next window to show once its Panel went to the terminal', async () => {
		const { goTo, keepConversation, over } = await shownIn(located('first'));
		expect(keepConversation).toHaveBeenCalled();
		over();
		keepConversation.mockClear();
		goTo(located('first'), 'in the terminal');
		expect(keepConversation).not.toHaveBeenCalled();
	});

	it('is named by the way on where the Panel comes to the terminal later', async () => {
		const { act, goTo, release, show, snapshot } = await shownIn(located('first'));
		release('as its Tab closes');
		await Promise.resolve();
		goTo(EXITED, 'in the terminal');
		show('ended');
		const left = snapshot();
		if (left.kind !== 'exited') throw new Error(`The Panel shows ${left.kind}.`);
		expect(left).toMatchObject({ conversationId: 'first', opening: false });

		act.mockResolvedValue({
			displaced: [],
			outcome: { kind: 'refused', reason: 'state-changed' },
		});
		const opened = left.reopening.here();
		expect(snapshot()).toMatchObject({ kind: 'exited', opening: true });

		await expect(opened).resolves.toEqual({ kind: 'refused', reason: 'state-changed' });
		expect(snapshot()).toMatchObject({ kind: 'exited', opening: false });
	});
});
