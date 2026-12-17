import type {
	AgentConversation,
	ConversationActivity,
	ConversationCapabilities,
	ConversationRequestRecord,
	ConversationTurn,
} from '../agent-conversation-model';
import {
	recordedSnapshot,
	type ConversationActions,
	type ConversationSnapshot,
} from '../agent-conversation-view';
import type {
	LiveAskedIn,
	LiveConversationActivity,
	LiveConversationFeed,
	LiveInterfaceAct,
	LiveInterfaceReading,
	LiveTerminalActions,
} from './agent-conversation-live-contract';
import { LiveRequests } from './LiveRequests';
import { LiveTerminal } from './LiveTerminal';

const MEGABYTE = 1024 * 1024;

/**
 * What the input box offers where the person sends through Antigravity CLI's terminal: while the Agent
 * works, Enter there queues a message until the turn ends, and a queued message can go into the turn
 * under way at once. Its commands, files and images are typed in the terminal.
 */
const TERMINAL_CAPABILITIES: ConversationCapabilities = {
	answersAfterTurn: false,
	attachesFiles: false,
	attachesImages: false,
	attachmentBytes: null,
	busySendModes: ['after-turn', 'into-turn'],
	commands: false,
	mentions: false,
	messagesSubagents: false,
	sendsCommands: false,
};
/** How tall the part of a record still being read is guessed to be, for each megabyte of it. */
const PLACEHOLDER_PIXELS_PER_MEGABYTE = 400;

function activityOf(state: LiveConversationActivity): ConversationActivity {
	return {
		compactingSince: null,
		label: null,
		retry: null,
		state,
		stopping: false,
		turnStartedAt: null,
	};
}

/**
 * A line the conversation leaves of what the person dealt with on the Agent's screen, which the
 * Agent's record keeps nothing of, where it stood then.
 */
interface LeftLine {
	/** The turn it stands in, after the item of it that was last then, or at its start for null. */
	readonly afterItem: string | null;
	readonly record: ConversationRequestRecord;
	readonly turn: string;
}

/** The turn with the lines left in it, each where it was left. */
function withLeftLines(turn: ConversationTurn, lines: readonly LeftLine[]): ConversationTurn {
	let items = turn.items;
	for (const line of lines) {
		if (line.turn !== turn.id) continue;
		const after =
			line.afterItem === null ? -1 : items.findIndex((item) => item.id === line.afterItem);
		const at = line.afterItem !== null && after === -1 ? items.length : after + 1;
		items = [...items.slice(0, at), line.record, ...items.slice(at)];
	}
	return items === turn.items ? turn : { ...turn, items };
}

/**
 * The conversation as the view takes it. A record ends with a turn it does not say has ended while
 * the Agent still works on it, so that turn shows as going on while the Agent works or waits for the
 * person, and as the record left it otherwise.
 */
function shownConversation(
	recorded: AgentConversation,
	activity: LiveConversationActivity,
	lines: readonly LeftLine[],
): AgentConversation {
	const conversation =
		lines.length === 0
			? recorded
			: {
					...recorded,
					entries: recorded.entries.map((entry) =>
						entry.kind === 'turn' ? withLeftLines(entry, lines) : entry,
					),
				};
	if (activity !== 'working' && activity !== 'waiting') return conversation;
	const last = conversation.entries.at(-1);
	if (last?.kind !== 'turn' || last.ending !== 'unfinished') return conversation;
	return {
		...conversation,
		entries: [...conversation.entries.slice(0, -1), { ...last, durationMs: null, ending: null }],
	};
}

/**
 * A conversation read from its Agent's record as the record grows, with what the Agent does now. The
 * record takes nothing from the person, so the feed's actions are none; where Orchbee can act on the
 * Agent's screen, `terminal` takes what the person does through the Agent's terminal instead, and
 * what the screen asks of the person shows as requests to answer.
 */
export class LiveRecordFeed implements LiveConversationFeed {
	#activity: LiveConversationActivity;
	#conversation: AgentConversation;
	#lines: readonly LeftLine[] = [];
	readonly #listeners = new Set<() => void>();
	readonly #requests: LiveRequests | null;
	#snapshot: ConversationSnapshot;
	readonly #terminal: LiveTerminal | null;
	#unread: number;

	constructor(
		conversation: AgentConversation,
		unread: number,
		activity: LiveConversationActivity,
		act: LiveInterfaceAct | null,
	) {
		this.#activity = activity;
		this.#conversation = conversation;
		this.#unread = unread;
		const changed = (): void => this.#changed();
		if (act === null) {
			this.#terminal = null;
			this.#requests = null;
			this.terminal = null;
		} else {
			const terminal = new LiveTerminal(act, conversation, activity, changed);
			const requests = new LiveRequests(act, changed, (record) => this.#leave(record));
			this.#terminal = terminal;
			this.#requests = requests;
			this.terminal = {
				answer: (answer) => requests.answer(answer),
				dismiss: (requestId) => requests.dismiss(requestId),
				send: (message) => terminal.send(message),
				sendQueuedNow: (messageId) => terminal.sendQueuedNow(messageId),
				stop: () => terminal.stop(),
			};
		}
		this.#snapshot = this.#take();
	}

	readonly actions: Partial<ConversationActions> = {};

	readonly terminal: LiveTerminalActions | null;

	readonly askedIn = (): LiveAskedIn => this.#requests?.askedIn() ?? null;

	readonly current = (): ConversationSnapshot => this.#snapshot;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	readonly now = (): number => Date.now();

	/** More of the record is read; `unread` bytes at its start are still to read. */
	show(conversation: AgentConversation, unread: number): void {
		this.#conversation = conversation;
		this.#unread = unread;
		this.#terminal?.recorded(conversation);
		this.#changed();
	}

	/** Leaves a line after what the conversation holds now that a screen was dealt with in the terminal. */
	noteHandledInTerminal(): void {
		this.#leave({
			blocking: true,
			id: `terminal-handled-${String(this.#lines.length + 1)}`,
			kind: 'request',
			origin: { kind: 'main' },
			outcome: 'elsewhere',
			request: { kind: 'terminal', note: null },
			time: Date.now(),
		});
	}

	/** What the Session reads of the Agent's screen now, whose requests show for the person to answer. */
	setInterface(reading: LiveInterfaceReading): void {
		this.#requests?.read(reading);
	}

	setActivity(activity: LiveConversationActivity): void {
		if (activity === this.#activity) return;
		this.#activity = activity;
		this.#terminal?.setActivity(activity);
		this.#changed();
	}

	dispose(): void {
		this.#terminal?.dispose();
		this.#requests?.dispose();
		this.#listeners.clear();
	}

	/** Leaves `record` in the conversation after what it holds now; a conversation without a turn has nowhere. */
	#leave(record: ConversationRequestRecord): void {
		const turn = this.#conversation.entries.filter((entry) => entry.kind === 'turn').at(-1);
		if (turn === undefined) return;
		this.#lines = [
			...this.#lines,
			{ afterItem: turn.items.at(-1)?.id ?? null, record, turn: turn.id },
		];
		this.#changed();
	}

	#take(): ConversationSnapshot {
		const terminal = this.#terminal;
		// A turn a message sent here started is under way before the Agent is seen working on it.
		const activity =
			terminal?.startedTurn(this.#conversation) === true ? 'working' : this.#activity;
		const conversation = shownConversation(this.#conversation, activity, this.#lines);
		const snapshot = recordedSnapshot(
			terminal === null ? conversation : terminal.placed(conversation),
			activityOf(activity),
			this.#unread === 0
				? null
				: Math.round((this.#unread / MEGABYTE) * PLACEHOLDER_PIXELS_PER_MEGABYTE),
		);
		return terminal === null
			? snapshot
			: {
					...snapshot,
					capabilities: TERMINAL_CAPABILITIES,
					pending: this.#requests?.pending() ?? snapshot.pending,
					queue: terminal.queued(),
				};
	}

	#changed(): void {
		this.#snapshot = this.#take();
		for (const listener of this.#listeners) listener();
	}
}
