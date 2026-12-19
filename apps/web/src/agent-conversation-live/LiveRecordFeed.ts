import type {
	AgentConversation,
	BackgroundTask,
	ConversationActivity,
	ConversationCapabilities,
	ConversationRequestRecord,
	ConversationSubagentState,
	ConversationTurn,
} from '../agent-conversation-model';
import { COMPACT_COMMAND } from '../agent-conversation-policy';
import {
	recordedSnapshot,
	type ConversationActions,
	type ConversationSnapshot,
} from '../agent-conversation-view';
import type {
	LiveAnswerResult,
	LiveAskedIn,
	LiveConversationActivity,
	LiveConversationFeed,
	LiveIntentsTaken,
	LiveInterfaceAct,
	LiveInterfaceReading,
	LiveTerminalActions,
	LiveUnreadScreen,
} from './agent-conversation-live-contract';
import { endedWithEarlierRun } from './endedWithEarlierRun';
import { LiveControls } from './LiveControls';
import { LiveConversationSwitch } from './LiveConversationSwitch';
import { LiveModelList } from './LiveModelList';
import { LiveRequests } from './LiveRequests';
import { LiveSettingsLines } from './LiveSettingsLines';
import { LiveSideQuestions } from './LiveSideQuestions';
import { LiveTerminal } from './LiveTerminal';
import { LiveUnreadWatch } from './LiveUnreadWatch';

const MEGABYTE = 1024 * 1024;

/**
 * What the input box offers where the person sends through Antigravity CLI's terminal: while the Agent
 * works, Enter there queues a message until the turn ends, and a queued message can go into the turn
 * under way at once. It reads any file of its computer, images too, that a message names as
 * `@path`, which is how the input box sends files the person picks there; of its commands, only
 * those the conversation does itself go from the input box where the Session takes no others.
 */
const TERMINAL_CAPABILITIES: ConversationCapabilities = {
	answersAfterTurn: false,
	attachesFiles: false,
	attachesImages: false,
	attachmentBytes: null,
	busySendModes: ['after-turn', 'into-turn'],
	commands: true,
	mentions: true,
	messagesSubagents: false,
	readsPaths: true,
	sendsCommands: false,
	sideQuestions: false,
};
/** The same where the Session runs the Agent's commands for the person. */
const COMMAND_CAPABILITIES: ConversationCapabilities = {
	...TERMINAL_CAPABILITIES,
	sendsCommands: true,
};
/** The same where it also asks the Agent questions on the side, as `/btw` does. */
const SIDE_CAPABILITIES: ConversationCapabilities = {
	...COMMAND_CAPABILITIES,
	sideQuestions: true,
};
/** How tall the part of a record still being read is guessed to be, for each megabyte of it. */
const PLACEHOLDER_PIXELS_PER_MEGABYTE = 400;
/** The longest one timer waits, as a timer takes no more than 2^31 - 1 milliseconds. */
const LONGEST_WAIT = 24 * 60 * 60 * 1000;

/** How the subagents stand whose states the record leaves open, by the step that started each. */
type SubagentStatesByStep = ReadonlyMap<string, ConversationSubagentState>;

const NO_STATES: SubagentStatesByStep = new Map();
const CLEARED: LiveAnswerResult = { kind: 'done' };
const CLEARED_UNSURE: LiveAnswerResult = { kind: 'unconfirmed' };

/** Whether the turn is the person's command to compact what came before, with nothing recorded of it yet. */
function compacts({ items, prompt }: ConversationTurn): boolean {
	return (
		items.length === 0 &&
		prompt?.via === 'command' &&
		prompt.text.kind === 'inline' &&
		prompt.text.text === COMPACT_COMMAND
	);
}

/** What the Agent does by its own screen; null for a reading that does not say. */
function activityOn(reading: LiveInterfaceReading): LiveConversationActivity | null {
	if (reading.kind !== 'read') return null;
	const { surface } = reading;
	// The Agent's list of its earlier conversations, and a page in its input box's place that asks
	// nothing, do not say whether a turn runs.
	if (surface.kind === 'conversations') return null;
	if (surface.kind === 'page') return surface.asking ? 'waiting' : null;
	if (surface.kind !== 'main') return 'waiting';
	if (!surface.busy) return 'idle';
	return surface.subagent === null ? 'working' : 'waiting';
}

/** When the Agent started the compaction the conversation ends with; null where it does not compact. */
function compactingSince({ entries }: AgentConversation): number | null {
	const last = entries.at(-1);
	if (last?.kind !== 'turn' || last.ending !== null || !compacts(last)) return null;
	return last.startedAt;
}

function activityOf(
	state: LiveConversationActivity,
	conversation: AgentConversation,
): ConversationActivity {
	return {
		compactingSince: compactingSince(conversation),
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
 * The turn with the states known of the subagents whose states the record leaves open, and those the
 * record leaves at work stopped where they worked for an earlier run of the Agent.
 */
function withSubagentStates(
	turn: ConversationTurn,
	states: SubagentStatesByStep,
	earlier: ReadonlySet<string>,
): ConversationTurn {
	let known = false;
	const items = turn.items.map((item) => {
		if (item.kind !== 'tool' || item.subagent === null) return item;
		let state: ConversationSubagentState | undefined;
		if (item.subagent.state === 'unknown') state = states.get(item.id);
		else if (earlier.has(item.id)) state = 'stopped';
		if (state === undefined) return item;
		known = true;
		return { ...item, subagent: { ...item.subagent, state } };
	});
	return known ? { ...turn, items } : turn;
}

function sameSteps(one: ReadonlySet<string>, other: ReadonlySet<string>): boolean {
	return one.size === other.size && [...one].every((step) => other.has(step));
}

/**
 * The conversation as the view takes it. A record ends with a turn it does not say has ended, or with
 * an error the Agent tries again after, while the Agent still works on it, so that turn shows as going
 * on while the Agent works or waits for the person, and as the record left it otherwise. A compaction
 * is recorded only once it is done, so one that an idle Agent has not recorded is one the person
 * stopped.
 */
function shownConversation(
	recorded: AgentConversation,
	activity: LiveConversationActivity,
	shownTurn: ((turn: ConversationTurn) => ConversationTurn) | null,
): AgentConversation {
	const conversation =
		shownTurn === null
			? recorded
			: {
					...recorded,
					entries: recorded.entries.map((entry) =>
						entry.kind === 'turn' ? shownTurn(entry) : entry,
					),
				};
	const last = conversation.entries.at(-1);
	if (last?.kind !== 'turn') return conversation;
	const unfinished = last.ending === 'unfinished';
	let ending: ConversationTurn['ending'];
	if (activity === 'working' || activity === 'waiting') {
		if (!unfinished && last.ending !== 'failed') return conversation;
		ending = null;
	} else if (activity === 'idle' && unfinished && compacts(last)) {
		ending = 'interrupted';
	} else {
		return conversation;
	}
	return {
		...conversation,
		entries: [...conversation.entries.slice(0, -1), { ...last, durationMs: null, ending }],
	};
}

/**
 * A conversation read from its Agent's record as the record grows, with what the Agent does now. The
 * record takes nothing from the person, so the feed's actions are none; where Orchbee can act on the
 * Agent's screen, `terminal` takes what the person does through the Agent's terminal instead, what
 * the screen asks of the person shows as requests to answer, the settings it names as controls, and
 * the questions asked on the side with their answers, which the record never holds.
 */
export class LiveRecordFeed implements LiveConversationFeed {
	/**
	 * What the Agent does: what its screen says, which tells a turn from what only the background
	 * still does, or else what the Session observes in its terminal.
	 */
	#activity: LiveConversationActivity;
	#agentStartedAt: number | null = null;
	readonly #controls: LiveControls | null;
	#conversation: AgentConversation;
	#disposed = false;
	/** The steps of the subagents the record leaves at work for an earlier run of the Agent. */
	#earlier: ReadonlySet<string> = new Set();
	/** When the next background task is over by itself, and the timer that takes it off the list then. */
	#ending: { readonly at: number; readonly timer: ReturnType<typeof setTimeout> } | null = null;
	#lines: readonly LeftLine[] = [];
	readonly #listeners = new Set<() => void>();
	readonly #models: LiveModelList | null;
	/** What the Session observes the Agent doing. */
	#observed: LiveConversationActivity;
	readonly #requests: LiveRequests | null;
	/** What the Agent does by its screen as last read; null where no reading says. */
	#screenActivity: LiveConversationActivity | null = null;
	/** Whether the last reading said what the Agent does. */
	#screenSays = false;
	/** Whether the Agent's own list of its earlier conversations is open, as its screen read last. */
	#agentListOpen = false;
	/** Whether the Agent's own input box holds text, as its screen read last as that box. */
	#agentDraft = false;
	readonly #settingsLines = new LiveSettingsLines();
	/** The questions asked the Agent on the side; null where the Session asks none. */
	readonly #sides: LiveSideQuestions | null;
	#snapshot: ConversationSnapshot;
	#subagentStates = NO_STATES;
	/** The turns with what is known of their subagents, so that one that stays as it was is the same. */
	#statedTurns = new WeakMap<ConversationTurn, ConversationTurn>();
	readonly #switch: LiveConversationSwitch | null;
	#unshownCommand: ConversationSnapshot['unshownCommand'] = null;
	readonly #terminal: LiveTerminal | null;
	#unread: number;
	/** Whether the Agent shows a screen the Session cannot read, and the command that opened it. */
	readonly #unreadScreen: LiveUnreadWatch | null;

	constructor(
		conversation: AgentConversation,
		unread: number,
		activity: LiveConversationActivity,
		act: LiveInterfaceAct | null,
		takes: LiveIntentsTaken,
	) {
		this.#activity = activity;
		this.#conversation = conversation;
		this.#observed = activity;
		this.#unread = unread;
		const changed = (): void => this.#changed();
		if (act === null) {
			this.#controls = null;
			this.#models = null;
			this.#sides = null;
			this.#switch = null;
			this.#terminal = null;
			this.#requests = null;
			this.#unreadScreen = null;
			this.terminal = null;
		} else {
			const models = new LiveModelList(act, changed);
			const controls = new LiveControls(models, changed, (setting, before, value) => {
				this.#settingsLines.changed(this.#conversation, setting, before, value);
			});
			const unreadScreen = new LiveUnreadWatch(
				changed,
				takes.closePage ? () => models.act({ kind: 'close-page' }) : null,
			);
			// A screen the Session cannot show that came soon after the person's command is the one it
			// opened, which the command's message then shows as gone in.
			const terminal = new LiveTerminal(
				models.act,
				conversation,
				activity,
				changed,
				takes.commands,
				unreadScreen,
			);
			const requests = new LiveRequests(
				models.act,
				changed,
				(record) => this.#leave(record),
				takes.trust,
			);
			const conversations = new LiveConversationSwitch(models.act);
			// A question on the side goes as the Agent's command for it.
			const sides =
				takes.sideQuestions && takes.commands
					? new LiveSideQuestions(
							models.act,
							changed,
							() => this.#conversation.entries.at(-1)?.id ?? null,
							activity,
						)
					: null;
			this.#controls = controls;
			this.#models = models;
			this.#sides = sides;
			this.#switch = conversations;
			this.#terminal = terminal;
			this.#requests = requests;
			this.#unreadScreen = unreadScreen;
			this.terminal = {
				answer: (answer) => requests.answer(answer),
				closeControl: (controlId) => controls.closeList(controlId),
				compact: () => terminal.compact(),
				dismiss: (requestId) => requests.dismiss(requestId),
				leaveControl: () => models.leave(),
				newConversation: () => conversations.start(),
				openControl: (controlId) => controls.openList(controlId),
				resume: (conversationId) => conversations.resume(conversationId),
				send: (message) => {
					conversations.stay();
					return sides?.ask(message) ?? terminal.send(message);
				},
				sendQueuedNow: (messageId) => terminal.sendQueuedNow(messageId),
				clearInput: takes.clearInput
					? async (text) => {
							const cleared = await models.act({ kind: 'clear-input', text });
							if (cleared.kind === 'confirmed') return CLEARED;
							return cleared.kind === 'refused'
								? { kind: 'refused', reason: cleared.reason }
								: CLEARED_UNSURE;
						}
					: null,
				setControl: (controlId, optionId) => controls.choose(controlId, optionId),
				stop: () => terminal.stop(),
				cancelSideQuestion: sides === null ? null : (questionId) => sides.cancel(questionId),
			};
		}
		this.#snapshot = this.#take();
	}

	readonly actions: Partial<ConversationActions> = {};

	readonly terminal: LiveTerminalActions | null;

	readonly askedIn = (): LiveAskedIn => this.#requests?.askedIn() ?? null;

	readonly unreadScreen = (): LiveUnreadScreen | null => this.#unreadScreen?.current() ?? null;

	readonly closeUnreadScreen = (): void => this.#unreadScreen?.close();

	readonly pageOpen = (): boolean => this.#unreadScreen?.pageOpen() ?? false;

	/** Whether another conversation the window hears of now is one the person went to from this one. */
	leaving(): boolean {
		return this.#switch?.leaving() ?? false;
	}

	readonly current = (): ConversationSnapshot => this.#snapshot;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	readonly now = (): number => Date.now();

	/** The conversation as its record has it. */
	recorded(): AgentConversation {
		return this.#conversation;
	}

	/** More of the record is read; `unread` bytes at its start are still to read. */
	show(conversation: AgentConversation, unread: number): void {
		this.#conversation = conversation;
		this.#unread = unread;
		this.#terminal?.recorded(conversation);
		this.#readEarlier();
		this.#changed();
	}

	/** When the Agent's present run started, with which all that earlier ones left going on is over. */
	setAgentStart(at: number | null): void {
		if (at === this.#agentStartedAt) return;
		this.#agentStartedAt = at;
		this.#readEarlier();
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

	/**
	 * What the Session reads of the Agent's screen now: whether a turn is under way, its settings, and
	 * the requests to answer.
	 */
	setInterface(reading: LiveInterfaceReading): void {
		const said = activityOn(reading);
		const listing = reading.kind === 'read' && reading.surface.kind === 'conversations';
		this.#screenSays = said !== null;
		// A screen the Session cannot read for a moment leaves what it read last. One that says nothing
		// of a turn, as the Agent's list of its earlier conversations, leaves it to what the Session
		// observes.
		if (reading.kind === 'read' || reading.kind === 'none') this.#screenActivity = said;
		const listWas = this.#agentListOpen;
		const draftWas = this.#agentDraft;
		if (reading.kind === 'read') this.#agentListOpen = listing;
		else if (reading.kind === 'none') this.#agentListOpen = false;
		// What the Agent's input box holds shows only with that box, and stays under what covers it.
		if (reading.kind === 'read' && reading.surface.kind === 'main') {
			this.#agentDraft = reading.surface.draft;
		} else if (reading.kind === 'none') this.#agentDraft = false;
		this.#settleActivity();
		this.#models?.read(reading);
		this.#controls?.read(reading);
		this.#requests?.read(reading);
		this.#sides?.read(reading);
		this.#unreadScreen?.read(reading);
		if (this.#agentListOpen !== listWas || this.#agentDraft !== draftWas) this.#changed();
	}

	/** What the Session observes the Agent doing, which counts where the Agent's screen does not say. */
	setActivity(activity: LiveConversationActivity): void {
		if (activity === this.#observed) return;
		this.#observed = activity;
		// Seen after the screen was last read, it is newer than what that said.
		if (!this.#screenSays) this.#screenActivity = null;
		this.#settleActivity();
	}

	/** The command a subagent's request on the Agent's screen leaves out; null for none to tell. */
	setUnshownCommand(command: ConversationSnapshot['unshownCommand']): void {
		this.#unshownCommand = command;
		this.#changed();
	}

	/** How the subagents stand whose states the record leaves open, as their own records say. */
	setSubagentStates(states: SubagentStatesByStep): void {
		this.#subagentStates = states;
		this.#statedTurns = new WeakMap();
		this.#changed();
	}

	dispose(): void {
		this.#disposed = true;
		if (this.#ending !== null) clearTimeout(this.#ending.timer);
		this.#ending = null;
		this.#controls?.dispose();
		this.#models?.dispose();
		this.#sides?.dispose();
		this.#switch?.dispose();
		this.#terminal?.dispose();
		this.#requests?.dispose();
		this.#unreadScreen?.dispose();
		this.#listeners.clear();
	}

	#settleActivity(): void {
		const activity = this.#screenActivity ?? this.#observed;
		if (activity === this.#activity) return;
		this.#activity = activity;
		this.#terminal?.setActivity(activity);
		this.#sides?.setActivity(activity);
		this.#changed();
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

	#endedEarlier(task: BackgroundTask): boolean {
		return endedWithEarlierRun(task, this.#conversation.source, this.#agentStartedAt);
	}

	#readEarlier(): void {
		const earlier = new Set<string>();
		for (const task of this.#conversation.background) {
			if (task.kind === 'subagent' && task.stepId !== null && this.#endedEarlier(task)) {
				earlier.add(task.stepId);
			}
		}
		if (sameSteps(this.#earlier, earlier)) return;
		this.#earlier = earlier;
		this.#statedTurns = new WeakMap();
	}

	/** The turn with what the record leaves out of it, or null where it leaves nothing out of any. */
	#shownTurn(): ((turn: ConversationTurn) => ConversationTurn) | null {
		const earlier = this.#earlier;
		const lines = this.#lines;
		const states = this.#subagentStates;
		if (lines.length === 0 && states.size === 0 && earlier.size === 0) return null;
		return (turn) => {
			let stated = this.#statedTurns.get(turn);
			if (stated === undefined) {
				stated = withSubagentStates(turn, states, earlier);
				this.#statedTurns.set(turn, stated);
			}
			return withLeftLines(stated, lines);
		};
	}

	/**
	 * What goes on in the background now: nothing that ended with an earlier run of the Agent or is
	 * over by its own time, and a subagent whose state the record leaves open only where its own
	 * record says it works.
	 */
	#background(): readonly BackgroundTask[] {
		const now = this.now();
		const tasks: BackgroundTask[] = [];
		let next: number | null = null;
		for (const task of this.#conversation.background) {
			if (this.#endedEarlier(task)) continue;
			if (task.endsAt !== null) {
				if (task.endsAt <= now) continue;
				next = Math.min(next ?? task.endsAt, task.endsAt);
			}
			if (task.kind !== 'subagent' || task.state !== 'unknown') tasks.push(task);
			else if (task.stepId !== null && this.#subagentStates.get(task.stepId) === 'running') {
				tasks.push({ ...task, state: 'running' });
			}
		}
		this.#awaitEnd(next);
		return tasks;
	}

	/** Takes the list anew once its next task is over by itself. */
	#awaitEnd(at: number | null): void {
		if (at === (this.#ending?.at ?? null)) return;
		if (this.#ending !== null) clearTimeout(this.#ending.timer);
		const end = (): void => {
			this.#ending = null;
			this.#changed();
		};
		this.#ending =
			at === null ? null : { at, timer: setTimeout(end, Math.min(at - this.now(), LONGEST_WAIT)) };
	}

	#take(): ConversationSnapshot {
		const terminal = this.#terminal;
		// A turn a message sent here started is under way before the Agent is seen working on it.
		const activity =
			terminal?.startedTurn(this.#conversation) === true ? 'working' : this.#activity;
		const recorded = shownConversation(this.#conversation, activity, this.#shownTurn());
		const conversation = terminal === null ? recorded : terminal.placed(recorded);
		const snapshot: ConversationSnapshot = {
			...recordedSnapshot(
				conversation,
				activityOf(activity, conversation),
				this.#unread === 0
					? null
					: Math.round((this.#unread / MEGABYTE) * PLACEHOLDER_PIXELS_PER_MEGABYTE),
			),
			background: this.#background(),
		};
		if (terminal === null) return snapshot;
		const last = conversation.entries.at(-1);
		let capabilities = TERMINAL_CAPABILITIES;
		if (this.#sides !== null) capabilities = SIDE_CAPABILITIES;
		else if (terminal.takesCommands) capabilities = COMMAND_CAPABILITIES;
		return {
			...snapshot,
			capabilities,
			controls:
				this.#controls?.controls(last?.kind === 'turn' && last.ending === null) ??
				snapshot.controls,
			conversation: this.#settingsLines.placed(conversation),
			pending: this.#requests?.pending() ?? snapshot.pending,
			queue: terminal.queued(),
			unshownCommand: this.#unshownCommand,
			agentListOpen: this.#agentListOpen,
			agentPageOpen: (this.#unreadScreen?.current()?.close ?? null) !== null,
			agentDraft: this.#agentDraft,
			agentScreenUnread: (this.#unreadScreen?.current() ?? null) !== null,
			sideQuestions: this.#sides?.asked(),
		};
	}

	#changed(): void {
		if (this.#disposed) return;
		this.#snapshot = this.#take();
		for (const listener of this.#listeners) listener();
	}
}
