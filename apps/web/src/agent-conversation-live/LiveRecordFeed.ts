import {
	asMessage,
	type AgentConversation,
	type BackgroundTask,
	type ConversationActivity,
	type ConversationContextSize,
	type ConversationItem,
	type ConversationRequestRecord,
	type ConversationRetry,
	type ConversationTurn,
	type ConversationUsage,
} from '../agent-conversation-model';
import {
	agentAway,
	agentOutOfReach,
	changedSince,
	COMPACT_COMMAND,
	pointAt,
	planUnderWay,
	type RewindPoint,
	type RewoundFiles,
} from '../agent-conversation-policy';
import {
	recordedSnapshot,
	type ConversationActionResult,
	type ConversationActions,
	type ConversationOutgoingMessage,
	type ConversationSnapshot,
} from '../agent-conversation-view';
import type {
	LiveActResult,
	LiveFirstMessage,
	LiveConversationActivity,
	LiveConversationFeed,
	LiveConversationOptions,
	LiveSendResult,
	LiveTerminalActions,
} from './agent-conversation-live-contract';
import { actResult } from './actResult';
import { answerResult } from './answerResult';
import { withAskers } from './asking-subagents';
import { calledSubject, stepsAskedAbout, withAwaitedStep, withCalls } from './awaited-step';
import { closeUnreadResult } from './closeUnreadResult';
import { endedInRecord } from './endedInRecord';
import { endedWithEarlierRun } from './endedWithEarlierRun';
import type { FeedNotes, LeftLine } from './feed-notes';
import type {
	LiveInterfaceAct,
	LiveInterfaceMain,
	LiveInterfaceReading,
	LiveInterfaceRefusal,
} from './live-interface-contract';
import { inputCapabilities } from './inputCapabilities';
import { leftByEarlierRun } from './leftByEarlierRun';
import { LiveBackground } from './LiveBackground';
import { LiveControlC } from './LiveControlC';
import { LiveControls } from './LiveControls';
import { LiveConversationSwitch } from './LiveConversationSwitch';
import { LiveDriver } from './LiveDriver';
import { LiveEndings } from './LiveEndings';
import { LiveGoingBack } from './LiveGoingBack';
import { LiveHeldMessages } from './LiveHeldMessages';
import { LiveModelList } from './LiveModelList';
import { LivePageWatch } from './LivePageWatch';
import { LivePlans } from './LivePlans';
import { LiveReply } from './LiveReply';
import { LiveRequests } from './LiveRequests';
import { LiveRewinds } from './LiveRewinds';
import { LiveSettingsLines } from './LiveSettingsLines';
import { LiveSideQuestions } from './LiveSideQuestions';
import { LiveStatusLine } from './LiveStatusLine';
import { LiveTerminal } from './LiveTerminal';
import { LiveTurnEnds } from './LiveTurnEnds';
import type { SubagentOwnCall } from './SubagentCall';
import type { SubagentStatesByStep } from './SubagentStates';
import { pageIntent } from './pageIntent';
import { placeholderHeight } from './placeholderHeight';
import { withoutSpace } from './withoutSpace';

/** The longest one timer waits, as a timer takes no more than 2^31 - 1 milliseconds. */
const LONGEST_WAIT = 24 * 60 * 60 * 1000;
const DONE: ConversationActionResult = { kind: 'done' };
const NOT_TYPED: ConversationActionResult = { kind: 'failed', reason: null };

/** How far apart two readings may put the same moment, as the screen counts whole seconds. */
const COUNT_SLACK = 1_500;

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
	switch (surface.kind) {
		case 'main':
			if (!surface.busy) return 'idle';
			if (surface.subagent !== null) return 'waiting';
			// The Agent waits like that between turns alone.
			return surface.shells.some(({ state }) => state === 'awaited')
				? 'awaiting-command'
				: 'working';
		case 'dialog':
		case 'question':
		case 'trust':
			return 'waiting';
		// A page in the input box's place does not say whether a turn runs behind it.
		case 'page':
			return null;
		case 'subagent':
			return surface.request === null ? null : 'waiting';
	}
}

/** Whether the Agent has no turn under way: it does nothing, or waits for the person's own command. */
function betweenTurns(activity: LiveConversationActivity | null): boolean {
	return activity === 'idle' || activity === 'awaiting-command';
}

/** When the Agent started the compaction the conversation ends with; null where it does not compact. */
function compactingSince({ entries }: AgentConversation): number | null {
	const last = entries.at(-1);
	if (last?.kind !== 'turn' || last.ending !== null || !compacts(last)) return null;
	return last.startedAt;
}

/** Whether `conversation` ends with a turn that goes on. */
function turnUnderWay({ entries }: AgentConversation): boolean {
	const last = entries.at(-1);
	return last?.kind === 'turn' && last.ending === null;
}

function activityOf(
	state: LiveConversationActivity,
	conversation: AgentConversation,
	retry: ConversationRetry | null,
): ConversationActivity {
	return {
		compactingSince: compactingSince(conversation),
		label: null,
		retry: state === 'working' ? retry : null,
		state,
		stopping: false,
		turnStartedAt: null,
	};
}

/**
 * The Agent's next try, as its screen read at `now` counts down to it, which stays the moment `known`
 * names while the screen goes on counting to it; now, where the screen has no room for the count.
 */
function nextTry(
	known: ConversationRetry | null,
	retry: LiveInterfaceMain['retry'],
	now: number,
): ConversationRetry | null {
	if (retry === null) return null;
	const { attempts, seconds } = retry;
	const attempt = retry.attempt + 1;
	const at = now + (seconds ?? 0) * 1000;
	if (known?.attempt === attempt && (seconds === null || Math.abs(known.at - at) < COUNT_SLACK)) {
		return known;
	}
	return { at, attempt, attempts };
}

/** Whether the person declined what `record` says they were asked. */
function declined({ request }: ConversationRequestRecord): boolean {
	return request.kind === 'approval' && request.option?.kind.startsWith('reject') === true;
}

/**
 * The turn with the lines left in it, each where it was left, in the order they were. That the person
 * declined a step needs no line once the step itself says so. A turn ends over that, and Antigravity
 * CLI at times records such a step only as cancelled with it.
 */
function withLeftLines(turn: ConversationTurn, lines: readonly LeftLine[]): ConversationTurn {
	const left = lines.filter((line) => line.turn === turn.id);
	if (left.length === 0) return turn;
	const held = new Set(turn.items.map(({ id }) => id));
	const refused = new Set(
		left.flatMap(({ about, afterItem, record }) => (about && declined(record) ? [afterItem] : [])),
	);
	const recorded = turn.items.map((item) =>
		item.kind === 'tool' && item.status === 'interrupted' && refused.has(item.id)
			? { ...item, status: 'denied' as const }
			: item,
	);
	const after = (item: ConversationItem | null): ConversationItem[] => {
		const told = item?.kind === 'tool' && item.status === 'denied';
		return left.flatMap(({ afterItem, record }) =>
			afterItem === (item?.id ?? null) && !(told && declined(record)) ? [record] : [],
		);
	};
	const items = [...after(null), ...recorded.flatMap((item) => [item, ...after(item)])];
	for (const { afterItem, record } of left) {
		if (afterItem !== null && !held.has(afterItem)) items.push(record);
	}
	return items.every((item, index) => item === turn.items[index]) ? turn : { ...turn, items };
}

/**
 * The turn with the states that the subagents' own records tell of those left open, and those of the
 * steps `ended` stopped, which the records still leave at work.
 */
function withSubagentStates(
	turn: ConversationTurn,
	states: SubagentStatesByStep,
	ended: ReadonlySet<string>,
): ConversationTurn {
	let known = false;
	const items = turn.items.map((item) => {
		if (item.kind !== 'tool' || item.subagent === null) return item;
		const own = states.get(item.id);
		const works = own === undefined ? item.subagent.state !== 'unknown' : own === 'running';
		const state = works && ended.has(item.id) ? 'stopped' : own;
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
 * `conversation`, of an Agent at work, with the turn that a compaction cut going on after it where the
 * record ends there: what comes next is recorded only once it is whole. The person's own command to
 * compact is over with it.
 */
function goingOnAfterCompaction(conversation: AgentConversation): AgentConversation {
	const { entries } = conversation;
	const [cut, compaction] = entries.slice(-2);
	if (cut?.kind !== 'turn' || cut.compacted !== true || compaction?.kind !== 'separator') {
		return conversation;
	}
	if (compacts(cut)) return conversation;
	const rest: ConversationTurn = {
		continued: true,
		durationMs: null,
		ending: null,
		id: `${cut.id}${compaction.id}`,
		items: [],
		kind: 'turn',
		prompt: null,
		startedAt: compaction.time,
		unrecognized: [],
	};
	return {
		...conversation,
		entries: [...entries.slice(0, -2), { ...cut, ending: 'completed' }, compaction, rest],
	};
}

/**
 * The conversation as the view takes it. A record ends with a turn it does not say has ended, or with
 * an error the Agent tries again after, while the Agent still works on it, so that turn shows as going
 * on while it is the one `underWay`, and as the record left it otherwise. A compaction is recorded only
 * once it is done, so one that an idle Agent has not recorded is one the person stopped, and one that
 * an Agent that exited has not is cut short with it. `shownTurn` puts into a turn what its record
 * leaves out, told which turn goes on.
 */
function shownConversation(
	recorded: AgentConversation,
	activity: LiveConversationActivity,
	underWay: ConversationTurn | null,
	shownTurn: (turn: ConversationTurn, underWay: ConversationTurn | null) => ConversationTurn,
): AgentConversation {
	const entries = recorded.entries.map((entry) =>
		entry.kind === 'turn' ? shownTurn(entry, underWay) : entry,
	);
	const conversation = entries.every((entry, index) => entry === recorded.entries[index])
		? recorded
		: { ...recorded, entries };
	const last = conversation.entries.at(-1);
	if (last?.kind !== 'turn') {
		const works = activity === 'working' || activity === 'waiting';
		return works ? goingOnAfterCompaction(conversation) : conversation;
	}
	const unfinished = last.ending === 'unfinished';
	let ending: ConversationTurn['ending'];
	if (underWay !== null) {
		if (!unfinished && last.ending !== 'failed') return conversation;
		ending = null;
	} else if ((betweenTurns(activity) || agentAway(activity)) && unfinished && compacts(last)) {
		ending = 'interrupted';
	} else {
		return conversation;
	}
	return {
		...conversation,
		entries: [...conversation.entries.slice(0, -1), { ...last, durationMs: null, ending }],
	};
}

function sameSize(one: ConversationContextSize, other: ConversationContextSize): boolean {
	if (one.kind === 'compacted' || other.kind === 'compacted') return one.kind === other.kind;
	return one.tokens === other.tokens;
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
	/**
	 * What the Agent's own input box holds, as its screen read last once it settled; null for nothing,
	 * and undefined before the first reading.
	 */
	#agentDraft: LiveInterfaceMain['draft'] | undefined;
	readonly #background: LiveBackground | null;
	/** At how many tokens the Agent compacts the conversation, as told last; null where nothing tells. */
	#compactsAt: number | null = null;
	/** The person's Ctrl+C; null where none goes to the Agent from here. */
	readonly #controlC: LiveControlC | null;
	readonly #controls: LiveControls | null;
	/** The conversation its record holds, without what the person went back past. */
	#conversation: AgentConversation;
	#disposed = false;
	readonly #driver: LiveDriver | null;
	/** The steps of the subagents that are over though the record leaves them at work. */
	#endedSubagents: ReadonlySet<string> = new Set();
	readonly #endings: LiveEndings;
	/** The way back to a message; null where the Session runs no commands. */
	readonly #goingBack: LiveGoingBack | null;
	/** Looks once more whether a message failed that left the Agent's queue only now; null for none. */
	#failing: ReturnType<typeof setTimeout> | null = null;
	/** What the person sent while the Agent starts again. */
	readonly #held: LiveHeldMessages | null;
	/**
	 * When the next background task is over by itself, or the last turn no more held back, and the timer
	 * that shows it then.
	 */
	#ending: { readonly at: number; readonly timer: ReturnType<typeof setTimeout> } | null = null;
	/** The text the window knows the Agent's own input box to hold whole; null for none. */
	#inAgentBox: string | null;
	#lines: readonly LeftLine[];
	readonly #listeners = new Set<() => void>();
	/** The Agent's input box and what stands around it, as read last; null before, and once gone. */
	#main: LiveInterfaceMain | null = null;
	readonly #models: LiveModelList | null;
	/** What the Session observes the Agent doing. */
	#observed: LiveConversationActivity;
	/** Whether the Agent's input box is on its screen, above which that says how the last turn ended. */
	#onMain = false;
	/** Whether a page of the Agent's stands in its input box's place, which says nothing of a turn. */
	#onPage = false;
	/** What stands in the place of the Agent's input box. */
	readonly #pages: LivePageWatch | null;
	/** The plans the person is to review. */
	readonly #plans: LivePlans | null;
	readonly #reply = new LiveReply();
	readonly #requests: LiveRequests | null;
	/** The Agent's next try at a request its model's service failed; null while it waits for none. */
	#retry: ConversationRetry | null = null;
	readonly #rewinds: LiveRewinds;
	/** What the Agent does by its screen as last read; null where no reading says. */
	#screenActivity: LiveConversationActivity | null = null;
	/** Whether the last reading said what the Agent does. */
	#screenSays = false;
	/** Whether the last reading was of a screen nothing here can read. */
	#screenUnread = false;
	readonly #settingsLines: LiveSettingsLines;
	/** The questions asked the Agent on the side; null where the Session runs no commands. */
	readonly #sides: LiveSideQuestions | null;
	#snapshot: ConversationSnapshot;
	readonly #statusLine: LiveStatusLine;
	#subagentStates: SubagentStatesByStep;
	/** The turns with what is known of their subagents, so that one that stays as it was is the same. */
	#statedTurns = new WeakMap<ConversationTurn, ConversationTurn>();
	readonly #switch: LiveConversationSwitch | null;
	readonly #terminal: LiveTerminal | null;
	readonly #turnEnds: LiveTurnEnds;
	#unread: number;
	/** How much of its context the conversation takes, the same object until that changes. */
	#usage: ConversationUsage | null = null;

	/** `notes` are what the feed knew that showed the conversation before; null for none. */
	constructor(
		recorded: AgentConversation,
		unread: number,
		activity: LiveConversationActivity,
		{
			act,
			commands,
			endings,
			handBack,
			inAgentBox,
			models: knownModels,
			noteCommands,
			noteEnding,
			noteModels,
			noteRewind,
			noteTurnEnd,
			rewinds: known,
			showTerminal,
			takes,
			turnEnds,
			typeControlC = null,
		}: Pick<
			LiveConversationOptions,
			| 'act'
			| 'commands'
			| 'endings'
			| 'handBack'
			| 'inAgentBox'
			| 'models'
			| 'noteCommands'
			| 'noteEnding'
			| 'noteModels'
			| 'noteRewind'
			| 'noteTurnEnd'
			| 'rewinds'
			| 'showTerminal'
			| 'takes'
			| 'turnEnds'
		> & {
			/** Types the person's Ctrl+C for any Agent; absent or null where the Session does not. */
			readonly typeControlC?: LiveInterfaceAct | null;
		},
		notes: FeedNotes | null = null,
	) {
		const rewinds = new LiveRewinds(recorded, known, noteRewind);
		const conversation = rewinds.conversation();
		this.#activity = activity;
		this.#conversation = conversation;
		this.#endings = new LiveEndings(endings, noteEnding);
		this.#rewinds = rewinds;
		this.#inAgentBox = inAgentBox;
		this.#lines = notes?.lines ?? [];
		this.#observed = activity;
		this.#settingsLines = notes?.settingsLines ?? new LiveSettingsLines();
		this.#statusLine = new LiveStatusLine(notes?.statusLine ?? null);
		this.#subagentStates = notes?.subagents ?? new Map();
		this.#turnEnds = new LiveTurnEnds(turnEnds, noteTurnEnd);
		this.#unread = unread;
		const changed = (): void => this.#changed();
		const controlC =
			typeControlC === null
				? null
				: new LiveControlC(typeControlC, {
						changed,
						closing: () => this.#models?.closing() ?? null,
						takesBack: act !== null,
					});
		this.#controlC = controlC;
		this.actions =
			controlC === null
				? {}
				: {
						noteGoingOn: () => controlC.goOn(),
						typeControlC: async () => {
							if (!agentAway(this.#activity)) return (await controlC.type()) ? DONE : NOT_TYPED;
							if (this.#activity === 'ended') showTerminal();
							return DONE;
						},
					};
		if (act === null) {
			this.#background = null;
			this.#controls = null;
			this.#driver = null;
			this.#goingBack = null;
			this.#held = null;
			this.#models = null;
			this.#pages = null;
			this.#plans = null;
			this.#requests = null;
			this.#sides = null;
			this.#switch = null;
			this.#terminal = null;
			this.terminal = null;
		} else {
			const driver = new LiveDriver(act, { changed, handBack, settled: () => this.#settle() });
			driver.knows(() => (this.#inAgentBox === null ? [] : [this.#inAgentBox]));
			const models = new LiveModelList(driver, changed, { known: knownModels, note: noteModels });
			const controls = new LiveControls(driver, models, changed, (setting, before, value) => {
				this.#settingsLines.changed(this.#conversation, setting, before, value);
			});
			const pages = new LivePageWatch(driver, () => {
				this.#settleActivity();
				changed();
			});
			const terminal = new LiveTerminal(driver, conversation, activity, changed, {
				kept: commands,
				keeps: noteCommands,
				pages,
				runs: takes.commands,
			});
			const requests = new LiveRequests(
				driver,
				pages,
				changed,
				(record) => this.#leave(record),
				takes.trust,
				notes?.requests,
			);
			const say = (text: string): Promise<LiveSendResult> =>
				terminal.send({
					attachments: [],
					localId: globalThis.crypto.randomUUID(),
					mode: null,
					text: asMessage(text),
				});
			const plans = new LivePlans(driver, pages, changed, say, notes?.plans);
			plans.recorded(conversation);
			const conversations = new LiveConversationSwitch(driver);
			const background = new LiveBackground(driver, {
				changed,
				ended: notes?.endedTasks,
				lists: takes.commands,
				tasks: () => this.#tasks(),
			});
			const goingBack = takes.commands
				? new LiveGoingBack(driver, (point) => this.#wentBackTo(point))
				: null;
			// A question on the side goes as the Agent's command for it.
			const sides = takes.commands
				? new LiveSideQuestions(
						driver,
						changed,
						() => this.#conversation.entries.at(-1)?.id ?? null,
						notes?.sideQuestions,
					)
				: null;
			const give = (
				message: ConversationOutgoingMessage,
				shown: boolean,
			): Promise<LiveSendResult> => {
				const goes = (): Promise<LiveSendResult> =>
					sides?.ask(message) ?? terminal.send(message, shown);
				// Written now, it would close the list that a task is being stopped on.
				return background.underWay?.then(goes) ?? goes();
			};
			const send = (
				message: ConversationOutgoingMessage,
				shown = false,
			): Promise<LiveSendResult> => {
				conversations.stay();
				return plans.holds()
					? plans.sendHeld().then(() => give(message, shown))
					: give(message, shown);
			};
			const held = new LiveHeldMessages(driver, {
				activity: () => this.#observed,
				changed,
				runs: takes.commands,
				send: (message) => send(message, true),
			});
			this.#background = background;
			this.#controls = controls;
			this.#driver = driver;
			this.#goingBack = goingBack;
			this.#held = held;
			this.#models = models;
			this.#pages = pages;
			this.#plans = plans;
			this.#requests = requests;
			this.#sides = sides;
			this.#switch = conversations;
			this.#terminal = terminal;
			this.terminal = {
				actOnPage: async (step) => {
					const page = pages.page();
					const point = rewinds.target(page, step);
					// The Agent's own list refuses a message from before the conversation was copied.
					const alone =
						step.kind === 'go-back' ||
						(point !== null && changedSince(this.#conversation, point.id)?.pastFork === true);
					if (goingBack !== null && point !== null && alone) {
						return goingBack.to(point, this.#conversation, 'stay');
					}
					if (step.kind === 'go-back') return { kind: 'refused', reason: 'state-changed' };
					const closesUnread = step.kind === 'close' && pages.unread() !== null;
					const outcome = await driver.act(pageIntent(step));
					if (closesUnread) return closeUnreadResult(outcome);
					if (outcome.kind === 'confirmed') {
						if (point !== null) {
							this.#wentBackTo(point);
							await goingBack?.words(point);
						}
					}
					return answerResult(outcome);
				},
				answer: (answer) =>
					plans.asks(answer.requestId) ? plans.answer(answer) : requests.answer(answer),
				cancelSideQuestion: sides === null ? null : (questionId) => sides.cancel(questionId),
				clearInput: async () => answerResult(await driver.act({ kind: 'clear-input' })),
				closeControl: (controlId) => controls.closeList(controlId),
				// One that goes past what waits for the Agent would take no notice of that.
				compact: () =>
					held.holds
						? Promise.resolve({ kind: 'refused', reason: 'turn-running' })
						: terminal.compact(),
				copyConversation: takes.commands ? () => conversations.copy() : null,
				dismiss: (requestId) => requests.dismiss(requestId),
				editQueued: (messageId) => held.takeBack(messageId, true) ?? terminal.editQueued(messageId),
				goBackTo: goingBack === null ? null : (id, files) => this.#goBackTo(goingBack, id, files),
				manageConversations: async () =>
					actResult(await driver.act({ kind: 'open-conversations' })),
				newConversation: () => conversations.start(),
				openControl: (controlId) => controls.openList(controlId),
				removeQueued: (messageId) =>
					held.takeBack(messageId, false) ?? terminal.removeQueued(messageId),
				resume: (conversationId) => conversations.resume(conversationId),
				send: (message) => (held.holds ? held.hold(message) : send(message)),
				sendQueuedNow: (messageId) => terminal.sendQueuedNow(messageId),
				setControl: (controlId, optionId) => controls.choose(controlId, optionId),
				stop: () => held.stop() ?? terminal.stop(),
				showBackground: (taskId) => background.show(taskId),
				stopBackground: (taskId) => background.stop(taskId),
				takeHandedBack: (id) => driver.take(id),
			};
		}
		this.#settleTurn(activity);
		this.#snapshot = this.#take();
	}

	readonly actions: Partial<ConversationActions>;

	readonly terminal: LiveTerminalActions | null;

	/** Whether another conversation the window hears of now is one the person went to from this one. */
	leaving(): boolean {
		return this.#switch?.leaving() ?? false;
	}

	/** Settles once what the person sent and is on its way to the Agent went or came back; null for none. */
	sending(): Promise<unknown> | null {
		return this.#held?.sending() ?? this.#terminal?.sending() ?? null;
	}

	/** What this feed knows that nothing would tell the next one, with which that one starts. */
	notes(): FeedNotes {
		return {
			endedTasks: this.#background?.ended ?? new Map(),
			lines: this.#lines,
			plans: this.#plans?.decided() ?? new Map(),
			requests: this.#requests?.notes() ?? null,
			settingsLines: this.#settingsLines,
			sideQuestions: this.#sides?.notes() ?? null,
			statusLine: this.#statusLine.rows(),
			subagents: this.#subagentStates,
		};
	}

	readonly current = (): ConversationSnapshot => this.#snapshot;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	readonly now = (): number => Date.now();

	/** Shows what the Agent took before the conversation showed, but for what the record has. */
	showFirst(messages: readonly LiveFirstMessage[]): void {
		this.#terminal?.showFirst(messages);
		this.#lookFailed();
	}

	/**
	 * What goes on in the background by the record. It leaves open how the subagents stand that it has
	 * at work in a turn it has no end of, once the Agent rests all the same, as after a stop.
	 */
	background(): readonly BackgroundTask[] {
		const { background, entries } = this.#conversation;
		const last = entries.at(-1);
		const cutShort =
			last?.kind === 'turn' &&
			last.ending === 'unfinished' &&
			betweenTurns(this.#activity) &&
			!this.#startsTurn();
		if (!cutShort) return background;
		return background.map((task) =>
			task.kind === 'subagent' && task.state === 'running' ? { ...task, state: 'unknown' } : task,
		);
	}

	/** More of the record is read; `unread` bytes at its start are still to read. */
	show(recorded: AgentConversation, unread: number): void {
		this.#rewinds.read(recorded);
		this.#conversation = this.#rewinds.conversation();
		this.#reply.recorded(this.#conversation);
		this.#terminal?.recorded(this.#conversation);
		this.#requests?.recorded(this.#conversation);
		this.#plans?.recorded(this.#conversation);
		// More of the record's start is nothing new.
		if (unread === this.#unread) this.#background?.recorded(this.now());
		this.#unread = unread;
		this.#placeEnding();
		this.#settleActivity();
		this.#changed();
	}

	/** When the Agent's present run started, with which all that earlier ones left going on is over. */
	setAgentStart(at: number | null): void {
		if (at === this.#agentStartedAt) return;
		this.#agentStartedAt = at;
		this.#placeEnding();
		this.#changed();
	}

	/**
	 * What the Session reads of the Agent's screen now: whether a turn is under way, its settings, the
	 * requests to answer, and what its input box and queue hold.
	 */
	setInterface(reading: LiveInterfaceReading): void {
		const said = activityOn(reading);
		this.#screenSays = said !== null;
		this.#onPage = reading.kind === 'read' && said === null;
		this.#screenUnread = reading.kind === 'unknown';
		// A screen that says nothing of a turn, as a page the Agent shows over one, leaves what it said
		// last, until the Session observes another.
		if (reading.kind === 'none') {
			this.#agentDraft = undefined;
			this.#main = null;
			this.#retry = null;
			this.#screenActivity = null;
			this.#endings.read(null, false);
		} else if (said !== null) this.#screenActivity = said;
		this.#onMain = false;
		// The Agent's list of its models takes the place of its input box.
		if (reading.kind === 'read' && reading.surface.kind === 'main') {
			this.#onMain = true;
			const { busy, compactsAt, ended, models, reply, retry } = reading.surface;
			this.#compactsAt = compactsAt;
			if (models === null) this.#main = reading.surface;
			this.#retry = nextTry(this.#retry, retry, this.now());
			if (this.#endings.read(ended, busy)) this.#failSent(true);
			this.#reply.read(reply, this.#conversation);
			this.#placeEnding();
		}
		this.#statusLine.read(reading);
		this.#controlC?.read(reading);
		this.#settleActivity();
		this.#pages?.read(reading);
		this.#background?.read(reading, this.now());
		this.#goingBack?.read(reading);
		this.#models?.read(reading);
		this.#controls?.read(reading);
		this.#terminal?.read(reading);
		this.#requests?.read(reading);
		this.#plans?.read(reading);
		this.#sides?.read(reading);
		this.#held?.read(reading);
		if (this.#driver?.quiet === true) this.#settle();
		else this.#changed();
	}

	/**
	 * What the Session observes the Agent doing, which counts where the Agent's screen does not say, or
	 * that it runs no more, with which all it did in the background is over.
	 */
	setActivity(activity: LiveConversationActivity): void {
		if (activity === this.#observed) return;
		this.#observed = activity;
		// Seen after the screen was last read, it is newer than what that said.
		if (!this.#screenSays) this.#screenActivity = null;
		this.#settleActivity();
		this.#held?.look();
	}

	/** What the Agent's screen leaves out of a subagent's request; null for nothing to tell. */
	setSubagentCall(call: SubagentOwnCall | null): void {
		this.#requests?.setSubagentCall(call);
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
		if (this.#failing !== null) clearTimeout(this.#failing);
		this.#failing = null;
		this.#held?.dispose();
		this.#background?.dispose();
		this.#controls?.dispose();
		this.#goingBack?.dispose();
		this.#models?.dispose();
		this.#sides?.dispose();
		this.#switch?.dispose();
		this.#terminal?.dispose();
		this.#requests?.dispose();
		this.#pages?.dispose();
		this.#driver?.dispose();
		this.#listeners.clear();
	}

	/**
	 * Takes the Agent's screen as it stands with nothing under way there: a page that shows is one for
	 * the person, what the Agent's input box holds was left there, and a status line that does not
	 * show is gone.
	 */
	#settle(): void {
		this.#statusLine.settle();
		this.#pages?.look();
		this.#lookFailed();
		if (this.#main !== null) this.#agentDraft = this.#wholeDraft(this.#main.draft);
		this.#terminal?.settle(this.#agentDraft?.text ?? null);
		this.#changed();
	}

	/**
	 * `shown`, what the Agent's input box shows, with the whole of the text the window knows it to hold
	 * where it shows only a part, for as long as it shows no other text.
	 */
	#wholeDraft(shown: LiveInterfaceMain['draft']): LiveInterfaceMain['draft'] {
		const known = this.#inAgentBox;
		if (known === null || shown === null) {
			this.#inAgentBox = null;
			return shown;
		}
		if (shown.text === null || withoutSpace(shown.text) === withoutSpace(known)) {
			return { text: known };
		}
		this.#inAgentBox = null;
		return shown;
	}

	/** Has the Agent go back to before the person's message with this id, which it does only at rest. */
	#goBackTo(
		goingBack: LiveGoingBack,
		messageId: string,
		files: RewoundFiles,
	): Promise<LiveActResult> {
		const refused = (reason: LiveInterfaceRefusal): Promise<LiveActResult> =>
			Promise.resolve({ kind: 'refused', reason });
		// The Agent takes a wait for the person's own command for work of its own.
		const works = this.#activity === 'working' || this.#activity === 'waiting';
		if (works || this.#activity === 'awaiting-command') return refused('turn-running');
		const point = pointAt(this.#conversation, messageId);
		return point === null
			? refused('state-changed')
			: goingBack.to(point, this.#conversation, files);
	}

	/** The Agent went back to `point`, and put what it kept of it into its input box. */
	#wentBackTo(point: RewindPoint): void {
		if (this.#disposed) return;
		this.#rewinds.wentTo(point);
		this.#conversation = this.#rewinds.conversation();
		this.#terminal?.recorded(this.#conversation);
		this.#plans?.recorded(this.#conversation);
		if (point.whole) this.#inAgentBox = point.kept;
		this.#changed();
	}

	/**
	 * Has the turn of the message sent last fail where the screen says, as it said before, that an error
	 * ended the last one; for a message that left the Agent's queue only now, once that stays so.
	 */
	#lookFailed(): void {
		this.#failSent(false);
		const at = this.#terminal?.mayFailAt() ?? null;
		if (at === null) return;
		this.#failing ??= setTimeout(() => {
			this.#failing = null;
			this.#lookFailed();
		}, at - Date.now());
	}

	/**
	 * Has the turn of the message sent last fail where the screen says that an error ended the last one:
	 * `anew`, or as it may have said of the turn before, in the same words. One that shows anything but
	 * the Agent's input box says nothing of that now.
	 */
	#failSent(anew: boolean): void {
		const { error } = this.#endings;
		if (error === null || !this.#onMain) return;
		if (this.#terminal?.failed(error, anew) !== true) return;
		this.#endings.ofLaterTurn();
		this.#placeEnding();
	}

	/** Takes what the screen says of the last turn's ending for the last turn, once the record has it. */
	#placeEnding(): void {
		const { entries, lastStep } = this.#conversation;
		const last = entries.at(-1);
		if (last?.kind !== 'turn') return;
		const started = this.#terminal?.startedTurn(this.#conversation) === true;
		const other = started || this.#terminal?.aheadOfRecord() === true;
		this.#endings.place(last, lastStep, other, leftByEarlierRun(last, this.#agentStartedAt));
	}

	/** The turn as it ended, as far as more than its record tells it. */
	#endedTurn(turn: ConversationTurn): ConversationTurn {
		return this.#endings.shown(turn, leftByEarlierRun(turn, this.#agentStartedAt));
	}

	/**
	 * Whether a message sent here started the last turn, on which the Agent is not seen at work yet.
	 * One that failed before it was is over.
	 */
	#startsTurn(): boolean {
		const last = this.#conversation.entries.at(-1);
		if (last?.kind !== 'turn' || this.#endedTurn(last) !== last) return false;
		return this.#terminal?.startedTurn(this.#conversation) === true;
	}

	/**
	 * Whether what stands in the place of the Agent's input box says nothing of a turn: a page of its
	 * own, or a screen that stays one nothing here can read.
	 */
	#boxCovered(): boolean {
		return this.#onPage || (this.#screenUnread && (this.#pages?.unread() ?? null) !== null);
	}

	/** Whether the record leaves open that a turn is under way. */
	#turnOpen(): boolean {
		const last = this.#conversation.entries.at(-1);
		return last?.kind === 'turn' && !endedInRecord(last);
	}

	/**
	 * What the Session observes, without what is no turn: the Agent waits for the person with its input
	 * box covered, and may work in the background, after a turn its record has the end of.
	 */
	#observedActivity(): LiveConversationActivity {
		if (!this.#boxCovered() || this.#observed === 'unknown') return this.#observed;
		return this.#turnOpen() ? this.#observed : 'idle';
	}

	/**
	 * What the Agent's screen said last of a turn; null for nothing. As a page opens over its input
	 * box, that may read as at work for an instant, which the page then leaves standing: with no turn
	 * open by its record, that was none.
	 */
	#activityOnScreen(): LiveConversationActivity | null {
		const said = this.#screenActivity;
		if (said === null || betweenTurns(said) || !this.#boxCovered()) return said;
		return this.#turnOpen() ? said : 'idle';
	}

	#settleActivity(): void {
		const activity = agentOutOfReach(this.#observed)
			? this.#observed
			: (this.#activityOnScreen() ?? this.#observedActivity());
		// What became of a turn shows once the machine it goes on at is back.
		if (activity !== 'disconnected') this.#settleTurn(activity);
		if (activity === this.#activity) return;
		this.#activity = activity;
		this.#terminal?.setActivity(activity);
		this.#changed();
	}

	/** Takes how the last turn stands where the Agent does `activity`, which may be no work of its. */
	#settleTurn(activity: LiveConversationActivity): void {
		const last = this.#conversation.entries.at(-1);
		if (last?.kind !== 'turn') return;
		const busy =
			!this.#leaves() &&
			(activity === 'working' || activity === 'waiting') &&
			!leftByEarlierRun(last, this.#agentStartedAt);
		// One a message sent here started is under way, whatever was read before.
		if (!busy && this.#startsTurn()) return;
		this.#turnEnds.read(last, { busy, rests: betweenTurns(this.#screenActivity) }, this.now());
	}

	/** Whether the person goes to another conversation, which the Agent now opens. */
	#leaves(): boolean {
		return this.#switch?.leaving() === true;
	}

	/**
	 * Leaves `record` in the conversation after the call it was about, or after what the conversation
	 * holds now where that names none; a conversation without a turn has nowhere.
	 */
	#leave(record: ConversationRequestRecord): void {
		const turn = this.#conversation.entries.filter((entry) => entry.kind === 'turn').at(-1);
		if (turn === undefined) return;
		const { origin, request } = record;
		const asked =
			request.kind === 'approval' && origin.kind === 'main'
				? stepsAskedAbout(turn, request.subject).at(-1)
				: undefined;
		const left =
			request.kind === 'approval' && asked !== undefined
				? { ...record, request: { ...request, subject: calledSubject(request.subject, asked) } }
				: record;
		const after = asked ?? turn.items.at(-1);
		this.#lines = [
			...this.#lines,
			{
				about: asked !== undefined,
				afterItem: after?.id ?? null,
				record: left,
				turn: turn.id,
			},
		];
		this.#changed();
	}

	/** Whether a task is over though the record leaves it going on: with its Agent, or by its screen. */
	#ended(task: BackgroundTask, now: number): boolean {
		return (
			agentAway(this.#observed) ||
			endedWithEarlierRun(task, this.#conversation.source, this.#agentStartedAt) ||
			this.#background?.over(task, now) === true
		);
	}

	#readSubagents(now: number): void {
		const ended = new Set<string>();
		for (const task of this.#conversation.background) {
			if (task.kind === 'subagent' && task.stepId !== null && this.#ended(task, now)) {
				ended.add(task.stepId);
			}
		}
		if (sameSteps(this.#endedSubagents, ended)) return;
		this.#endedSubagents = ended;
		this.#statedTurns = new WeakMap();
	}

	/** The turn with what the record leaves out of it; `underWay` is the one that goes on, if any does. */
	#shownTurn(turn: ConversationTurn, underWay: ConversationTurn | null): ConversationTurn {
		const ended = turn === underWay ? turn : this.#turnEnds.shown(this.#endedTurn(turn));
		let stated = this.#statedTurns.get(ended);
		if (stated === undefined) {
			stated = withSubagentStates(ended, this.#subagentStates, this.#endedSubagents);
			this.#statedTurns.set(ended, stated);
		}
		const shown = this.#plans?.shown(stated) ?? stated;
		return withLeftLines(shown, this.#lines);
	}

	/**
	 * What goes on in the background now: nothing that ended with an earlier run of the Agent or by
	 * what its screen tells, or is over by its own time, and a subagent by its own record where that is
	 * read, else where the conversation's says it works.
	 */
	#tasks(now = this.now()): readonly BackgroundTask[] {
		const tasks: BackgroundTask[] = [];
		for (const task of this.#conversation.background) {
			if (this.#ended(task, now)) continue;
			if (task.endsAt !== null && task.endsAt <= now) continue;
			const own = task.stepId === null ? undefined : this.#subagentStates.get(task.stepId);
			if (task.kind !== 'subagent' || (own === undefined && task.state !== 'unknown')) {
				tasks.push(task);
			} else if (own === 'running') tasks.push({ ...task, state: 'running' });
		}
		const background = this.#background;
		return background === null
			? tasks
			: tasks.map((task) => ({ ...task, canStop: background.stops(task) }));
	}

	/**
	 * Until when the end of `turn` is held back, which neither its record nor the Agent's screen tells
	 * yet; null where one of them does, or nothing came for a moment.
	 */
	#heldUntil(turn: ConversationTurn): number | null {
		if (this.#endedTurn(turn) !== turn) return null;
		return this.#turnEnds.heldUntil(turn, this.now());
	}

	/** Shows the conversation anew at the first of `times` that is one. */
	#awaitEnd(times: readonly (number | null)[]): void {
		const next = Math.min(...times.filter((time) => time !== null));
		const at = Number.isFinite(next) ? next : null;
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
		const started = this.#startsTurn();
		let activity = this.#activity;
		if (started) activity = 'working';
		else if (this.#leaves() && !agentOutOfReach(activity)) activity = 'idle';
		const lastTurn = this.#conversation.entries.at(-1);
		const held = lastTurn?.kind === 'turn' ? this.#heldUntil(lastTurn) : null;
		const goesOn =
			lastTurn?.kind === 'turn' && (started || held !== null || this.#turnEnds.goesOn(lastTurn));
		const now = this.now();
		this.#readSubagents(now);
		const background = this.#tasks(now);
		const settles = background.length === 0 ? null : (this.#background?.settles(now) ?? null);
		this.#awaitEnd([held, settles, ...background.map(({ endsAt }) => endsAt)]);
		const shown = shownConversation(
			this.#conversation,
			activity,
			goesOn ? lastTurn : null,
			(turn, underWay) => this.#shownTurn(turn, underWay),
		);
		const recorded = this.#reply.placed(shown, goesOn || turnUnderWay(shown));
		// An Agent that does not run asks and shows nothing, nor does one nobody reaches.
		const runs = !agentOutOfReach(activity);
		const requests = runs
			? [...(this.#requests?.pending() ?? []), ...(this.#plans?.pending() ?? [])]
			: [];
		const asked = withAwaitedStep(
			terminal === null ? recorded : terminal.placed(recorded, this.#endings.stopped),
			requests,
		);
		const conversation = this.#held?.placed(asked) ?? asked;
		const snapshot: ConversationSnapshot = {
			...recordedSnapshot(
				conversation,
				activityOf(activity, conversation, this.#retry),
				placeholderHeight(this.#unread),
			),
			background,
			plan: planUnderWay(conversation),
		};
		if (terminal === null) return snapshot;
		return {
			...snapshot,
			agentDraft: runs ? this.#agentDraft : undefined,
			agentPage: runs ? (this.#pages?.page() ?? null) : null,
			agentScreenUnread: runs ? (this.#pages?.unread() ?? null) : null,
			agentStatusLine: runs ? this.#statusLine.rows() : null,
			awaited: this.#held?.awaited(),
			capabilities: inputCapabilities(terminal.takesCommands),
			controls: this.#controls?.controls(turnUnderWay(asked)) ?? snapshot.controls,
			conversation: this.#settingsLines.placed(conversation),
			exitArmed: runs && this.#controlC?.armed === true,
			handedBack: this.#driver?.handedBack(),
			pending: withAskers(withCalls(requests, asked), asked),
			queue: [...terminal.queued(), ...(this.#held?.queued() ?? [])],
			reviews: runs ? (this.#plans?.untold() ?? 0) : 0,
			sideQuestions: this.#sides?.asked(),
			usage: this.#usageNow(),
		};
	}

	/** How much of its model's context the conversation takes; null until its record tells. */
	#usageNow(): ConversationUsage | null {
		const size = this.#conversation.context;
		const compactsAt = this.#compactsAt;
		const last = this.#usage?.context ?? null;
		if (size === null) this.#usage = null;
		else if (last === null || last.compactsAt !== compactsAt || !sameSize(last.size, size)) {
			this.#usage = {
				context: { compactsAt, size },
				cost: null,
				durationMs: null,
				quota: null,
			};
		}
		return this.#usage;
	}

	#changed(): void {
		if (this.#disposed) return;
		this.#snapshot = this.#take();
		for (const listener of this.#listeners) listener();
	}
}
