import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import { joinedTexts } from '../../agent-conversation-model';
import {
	loadAgentConversationLive,
	type AgentConversationLiveModule,
	type ConversationEnding,
	type LiveActResult,
	type LiveFirstMessage,
	type LiveKeptCommand,
	type LiveKnownModels,
	type LiveConversation,
	type LiveConversationActivity,
	type LiveConversationDraft,
	type LiveConversationFeed,
	type LiveInterfaceReading,
	type LiveIntentsTaken,
	type LiveInterfaceAct,
	type LiveInterfaceIntent,
	type LiveKeptConversation,
	type LiveRecordFollow,
	type LiveRecordReader,
	type LiveRecordState,
	type LiveReopening,
	type LiveReturnedMessage,
	type LiveSubagentRecords,
} from '../../agent-conversation-live';
import type { ConversationRewind } from '../../agent-conversation-policy';
import type {
	ConversationSight,
	ConversationViewKeep,
	ConversationViewMemory,
} from '../../agent-conversation-view';
import type {
	WorkbenchAgentConversationFollow,
	WorkbenchAgentConversationState,
	WorkbenchAgentConversations,
	WorkbenchAgentInterfaces,
	WorkbenchAgentInterfaceWatch,
	WorkbenchAgentStartProgress,
	WorkbenchConversationAbsence,
	WorkbenchConversationName,
	WorkbenchConversationPlace,
	WorkbenchConversationProvider,
} from '../types/workbench-agent-conversations';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import { WorkbenchAgentExit } from './WorkbenchAgentExit';
import type { WorkbenchAgentPanelRecords } from './WorkbenchAgentPanelRecords';
import { WorkbenchAskedExits } from './WorkbenchAskedExits';
import { WorkbenchAwaitedRecords } from './WorkbenchAwaitedRecords';
import { CONVERSATION_COMES_MS } from './workbench-conversation-wait';
import {
	WorkbenchConversationDraft,
	type WorkbenchConversationDraftMemory,
} from './WorkbenchConversationDraft';
import { WorkbenchKeptConversations } from './WorkbenchKeptConversations';
import { WorkbenchReadiedTerminals } from './WorkbenchReadiedTerminals';

/** What carries out the person's intents on the screens of the Agents in the Session's terminals. */
type AgentInterfaceAct = NonNullable<WorkbenchAuthority['actOnAgentInterface']>;

/** What a Panel shows of the conversation of the Agent in one of its terminals. */
export type WorkbenchConversationShown =
	| { readonly kind: 'locating' }
	/** Nothing of it was read yet, and the machine its Agent runs on is out of reach. */
	| { readonly kind: 'disconnected' }
	| { readonly kind: 'absent'; readonly reason: WorkbenchConversationAbsence }
	/** The Session could not say where the conversation is. */
	| { readonly kind: 'unavailable' }
	/** The record is known and cannot be read. */
	| { readonly kind: 'unreadable' }
	/** The record is known and the conversation's first view is being read. */
	| { readonly kind: 'opening' }
	/** The code that shows conversations did not load. */
	| { readonly kind: 'load-failed' }
	/** The record could not be read into a conversation. */
	| { readonly kind: 'read-failed' }
	/** The Agent exited with none of its conversations open here, and can be opened again. */
	| {
			readonly kind: 'exited';
			/** The ID of the conversation it was in, to go on with; null where the window saw none. */
			readonly conversationId: string | null;
			readonly module: AgentConversationLiveModule;
			/** Whether it starts there again. */
			readonly opening: boolean;
			readonly reopening: LiveReopening;
			/** Shows the terminal in its place, by the person's Ctrl+C. */
			readonly showTerminal: () => void;
	  }
	| {
			readonly kind: 'shown';
			readonly conversation: LiveConversation;
			/** What the person typed in the conversation's input box and has not sent. */
			readonly draft: LiveConversationDraft;
			/** Where another run of the Agent has the conversation open too; null for none. */
			readonly elsewhere: WorkbenchConversationPlace | null;
			readonly feed: LiveConversationFeed;
			/** Where the conversation's views keep where the person reads it. */
			readonly keep: ConversationViewKeep;
			readonly module: AgentConversationLiveModule;
			/** The ID of the conversation before this one, to go back to while this one is empty; null for none. */
			readonly previous: string | null;
			/** Opens the Agent again once it exited; null where nothing can. */
			readonly reopening: LiveReopening | null;
			readonly subagents: LiveSubagentRecords;
	  };

/** The Agent in a Panel's terminal as its conversation starts to show. */
interface WorkbenchConversationStart {
	/** What it does now. */
	readonly activity: LiveConversationActivity;
	readonly provider: WorkbenchConversationProvider;
	/**
	 * Asks the Session for the folder the terminal stands in, where the window does not know it, as
	 * the terminal tells it only while it shows.
	 */
	readonly readWorkspace?: (() => Promise<string | null>) | undefined;
	/** The folder its files are named from; null while the window knows none. */
	readonly workspace: string | null;
}

/** One Panel's hold of its conversation, which ends with `release`. */
export interface WorkbenchConversationHold {
	readonly getSnapshot: () => WorkbenchConversationShown;
	readonly subscribe: (listener: () => void) => () => void;
	setActivity(activity: LiveConversationActivity): void;
	/** The Agent that runs in the terminal now, as the Panel observes it. */
	setProvider(provider: WorkbenchConversationProvider): void;
	/** Reads or loads again after a failure. */
	retry(): void;
	release(): void;
}

const LOCATING: WorkbenchConversationShown = { kind: 'locating' };
const DISCONNECTED: WorkbenchConversationShown = { kind: 'disconnected' };
const UNAVAILABLE: WorkbenchConversationShown = { kind: 'unavailable' };
const UNREADABLE: WorkbenchConversationShown = { kind: 'unreadable' };
const OPENING: WorkbenchConversationShown = { kind: 'opening' };
const LOAD_FAILED: WorkbenchConversationShown = { kind: 'load-failed' };
const READ_FAILED: WorkbenchConversationShown = { kind: 'read-failed' };

/** The chunk that shows conversations, and what reads their records. */
interface LoadedChunk {
	readonly module: AgentConversationLiveModule;
	/** One for all the window's conversations. */
	readonly reader: LiveRecordReader;
}

/** The chunk that shows conversations, loaded once for the window when a conversation first shows. */
class ConversationChunk {
	#failed = false;
	readonly #listeners = new Set<() => void>();
	#loaded: LoadedChunk | null = null;
	#loading = false;

	get failed(): boolean {
		return this.#failed;
	}

	/** The chunk, loading it the first time; null until it loads. */
	loaded(): LoadedChunk | null {
		if (this.#loaded === null && !this.#loading && !this.#failed) this.#load();
		return this.#loaded;
	}

	/** Has all there that reads a conversation, while the Session still finds which one. */
	prepare(): void {
		this.loaded()?.reader.start();
	}

	retry(): void {
		if (!this.#failed) return;
		this.#failed = false;
		this.#load();
	}

	subscribe(listener: () => void): () => void {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	}

	dispose(): void {
		this.#loaded?.reader.dispose();
	}

	#load(): void {
		this.#loading = true;
		loadAgentConversationLive().then(
			(module) => {
				this.#loading = false;
				this.#loaded = { module, reader: module.openRecordReader() };
				if (this.#listeners.size > 0) this.prepare();
				this.#changed();
			},
			() => {
				this.#loading = false;
				this.#failed = true;
				this.#changed();
			},
		);
	}

	#changed(): void {
		for (const listener of this.#listeners) listener();
	}
}

/**
 * What the window remembers of the conversations in its terminals while no Panel shows them, so that
 * it is there again when one does. It is in memory only and goes with the window: nothing stores any
 * of it but which conversation each terminal's Agent was in last.
 */
interface ConversationMemory extends WorkbenchConversationDraftMemory {
	/** The records to come of conversations that showed no more before they had one. */
	readonly awaited: WorkbenchAwaitedRecords;
	/** The commands and messages of each conversation that its record leaves out, by `conversationKey`. */
	readonly commands: Map<string, readonly LiveKeptCommand[]>;
	/** The Agents the person had exit from their conversations, by their terminals. */
	readonly exits: WorkbenchAskedExits;
	/** What each terminal's Agent took before a conversation showed there, until one shows. */
	readonly first: Map<TerminalPresentationId, readonly LiveFirstMessage[]>;
	/** The conversations shown last, as they stood when they showed no more. */
	readonly kept: WorkbenchKeptConversations;
	/** The last conversation seen in each terminal whose Agent can be sent back to it. */
	readonly last: Map<string, WorkbenchConversationName>;
	/** Each Agent's list of its models as the window last read it, which any of its conversations shows. */
	readonly models: Map<WorkbenchConversationProvider, LiveKnownModels>;
	/** The terminals that stand ready beneath their conversations, for the Agents to exit there. */
	readonly readied: WorkbenchReadiedTerminals;
	/** How turns of each conversation ended that its record does not say, by `conversationKey`. */
	readonly endings: Map<string, readonly ConversationEnding[]>;
	/** Where the person went back to in each conversation, by `conversationKey`, the last one last. */
	readonly rewinds: Map<string, readonly ConversationRewind[]>;
	/** When turns of each conversation were over by what the window saw, by `conversationKey`. */
	readonly turnEnds: Map<string, ReadonlyMap<string, number>>;
	/**
	 * What the views of the conversations shown last remember of where the person reads each, by
	 * `conversationKey`, the latest last.
	 */
	readonly views: Map<string, ConversationViewMemory>;
}

/** How many conversations' views the window remembers where the person reads them. */
const VIEWS_KEPT = 64;

/** The key of the conversation `id` in a terminal, or of its conversation before one. */
function conversationKey(presentationId: string, id: string | null): string {
	return id === null ? `${presentationId}\n` : `${presentationId}\n${id}`;
}

/**
 * Gives the conversation `to` what the window saw of the one it was forked from, whose turns it starts
 * with, for each kind of note it has none of.
 */
function noteForked(memory: ConversationMemory, from: string, to: string): void {
	const give = <Noted>(notes: Map<string, Noted>): void => {
		const noted = notes.get(from);
		if (noted !== undefined && !notes.has(to)) notes.set(to, noted);
	};
	give(memory.commands);
	give(memory.endings);
	give(memory.rewinds);
	give(memory.turnEnds);
}

/** What went to a terminal's Agent in its conversation before that had a record, as that closed. */
function unrecordedIn({ commands }: ConversationMemory, presentationId: string) {
	return commands.get(conversationKey(presentationId, null)) ?? [];
}

/**
 * Lets go of what went to the Agent of a terminal, which is gone, in a conversation that never had a
 * record: the next Agent's there is another. What nothing told the end of is the person's to send
 * again. Where the conversation got its record once it showed no more, all of it stays with that one,
 * which is none that showed here before: the person had the Agent go back to such a one instead.
 */
function forgetUnrecorded(memory: ConversationMemory, presentationId: string): void {
	const { awaited, commands, drafts, views } = memory;
	const key = conversationKey(presentationId, null);
	const sent = unrecordedIn(memory, presentationId);
	const recorded = awaited.end(presentationId);
	commands.delete(key);
	const its = conversationKey(presentationId, recorded);
	if (recorded !== null && !views.has(its)) {
		commands.set(its, [...(commands.get(its) ?? []), ...sent]);
		return;
	}
	const back = sent.filter(({ returns }) => returns);
	if (back.length === 0) return;
	const { over, text } = drafts.get(key) ?? { over: null, text: '' };
	drafts.set(key, { over, text: [...back.map((one) => one.text), text].reduce(joinedTexts) });
}

/**
 * Where the views of one conversation keep where the person reads it, which stays with the
 * conversation that the conversation before the Agent's first message goes on as, and what the last
 * one had in sight, which goes with the open conversation.
 */
class ConversationViewKeeping implements ConversationViewKeep {
	#key: string;
	#left: ConversationSight | null;
	readonly #views: Map<string, ConversationViewMemory>;

	constructor(
		views: Map<string, ConversationViewMemory>,
		key: string,
		left: ConversationSight | null,
	) {
		this.#views = views;
		this.#key = key;
		this.#left = left;
	}

	readonly sight = {
		leave: (sight: ConversationSight): void => {
			this.#left = sight;
		},
		left: (): ConversationSight | null => this.#left,
	};

	remembered(make: () => ConversationViewMemory): ConversationViewMemory {
		const views = this.#views;
		const memory = views.get(this.#key) ?? make();
		views.delete(this.#key);
		views.set(this.#key, memory);
		for (const key of views.keys()) {
			if (views.size <= VIEWS_KEPT) break;
			views.delete(key);
		}
		return memory;
	}

	/** The entry the person reads further up in the conversation; null where they read at its end. */
	reads(): string | null {
		return this.#views.get(this.#key)?.reads() ?? null;
	}

	/** Goes on as the conversation `key` names. */
	moveTo(key: string): void {
		const views = this.#views;
		const memory = views.get(this.#key);
		views.delete(this.#key);
		this.#key = key;
		if (memory !== undefined) views.set(key, memory);
	}
}

/** What a conversation shows in place of what its Agent does while that one is away; else null. */
type AgentAway = ReturnType<WorkbenchAgentExit['look']>;

const NO_RECORD: LiveRecordState = { kind: 'none' };
const UNREADABLE_RECORD: LiveRecordState = { kind: 'unreadable' };

/**
 * The record a subagent's follow names, as the conversation view takes it: none until the subagent
 * writes one, as before its transcript exists, and unreadable where the Session names none.
 */
function subagentRecord(follow: WorkbenchAgentConversationFollow): LiveRecordFollow {
	let seen: WorkbenchAgentConversationState | null = null;
	let state = NO_RECORD;
	const recordOf = (followed: WorkbenchAgentConversationState): LiveRecordState => {
		switch (followed.kind) {
			case 'locating':
				return NO_RECORD;
			case 'absent':
				return followed.reason === 'not-started' ? NO_RECORD : UNREADABLE_RECORD;
			case 'unavailable':
				return UNREADABLE_RECORD;
			case 'located':
				if (followed.unreadable) return UNREADABLE_RECORD;
				return followed.record === null ? NO_RECORD : { kind: 'file', record: followed.record };
		}
	};
	return {
		close: () => follow.close(),
		getSnapshot: () => {
			const followed = follow.getSnapshot();
			if (followed !== seen) {
				seen = followed;
				state = recordOf(followed);
			}
			return state;
		},
		subscribe: follow.subscribe,
	};
}

/** The conversation read now: its ID, null for one before the Agent's first message. */
interface OpenConversation {
	id: string | null;
	/** Its draft, which a view gone with the conversation still writes as the view goes. */
	readonly draft: WorkbenchConversationDraft;
	/** Where another run of its Agent has it open too, as the Session said last; null for nowhere. */
	elsewhere: WorkbenchConversationPlace | null;
	readonly keep: ConversationViewKeeping;
	readonly live: LiveConversation;
	readonly provider: WorkbenchConversationProvider;
	readonly stop: () => void;
	/** The folder it names its files from. */
	readonly workspace: string | null;
}

/** A conversation to open. */
interface ConversationToOpen {
	readonly activity: LiveConversationActivity;
	readonly elsewhere: WorkbenchConversationPlace | null;
	readonly id: string | null;
	/** As the window kept it since it showed last; null for one it did not. */
	readonly kept: LiveKeptConversation | null;
	readonly provider: WorkbenchConversationProvider;
	/** What was in sight of it as it showed last; null for nothing. */
	readonly sight: ConversationSight | null;
	readonly workspace: string | null;
}

/** What the window's Panels show, as far as their conversations have a say in it. */
interface ConversationPanelViews {
	/** Has the Panel of an Agent that exited as it started go on showing its conversation. */
	exitedAtStart(presentationId: string): void;
	/** Has the Panel of an Agent that exited show its terminal, and its conversation no more. */
	leaveConversation(presentationId: string): void;
	/** Keeps for the windows after this one which conversation each terminal's Agent was in last. */
	readonly records: Pick<WorkbenchAgentPanelRecords, 'keepConversation' | 'panels'>;
}

/** The Ports a Panel's conversation takes from the window, each absent where its Session lacks it. */
interface ConversationPorts {
	readonly act: AgentInterfaceAct | undefined;
	readonly conversations: WorkbenchAgentConversations;
	readonly interfaces: WorkbenchAgentInterfaces | undefined;
	readonly records: ConversationPanelViews['records'] | undefined;
	/** Has the Panel of an Agent that exited go from its conversation to its terminal. */
	readonly showTerminal: (presentationId: string) => void;
	/** What `act` takes beyond the intents it always does. */
	readonly takes: LiveIntentsTaken;
}

/**
 * How long a conversation that no longer shows goes on for a message that waits for its Agent to
 * start: longer than the Session itself waits for an Agent that comes back to its conversation.
 */
const SENDING_MS = 90_000;

/**
 * How long the conversation of an Agent that the person had exit stays as it is for its Panel to go to
 * the terminal, as it does once the window hears that the Agent is gone.
 */
const LEAVES_MS = 2_000;

const TAKES_NOTHING_MORE: LiveIntentsTaken = { commands: false, controlC: false, trust: false };
const NO_SCREEN: LiveInterfaceReading = { kind: 'none' };
const UNSUPPORTED: LiveActResult = { kind: 'refused', reason: 'unsupported' };

/** Whether Orchbee acts on the screen of this Agent for the person, where the Session serves that. */
function actsOn(provider: WorkbenchConversationProvider): boolean {
	return provider === 'antigravity';
}

/** Whether the Session starts an Agent in the terminal now, as the progress of that start says. */
function startsNow(start: WorkbenchAgentStartProgress | null): boolean {
	switch (start?.state) {
		case 'starting':
		case 'typing':
		case 'waiting':
			return true;
		case 'delivered':
		case 'failed':
		case 'unsure':
		case undefined:
			return false;
	}
}

/** Whether the Agent's screen shows its own input box, with nothing of its own in that one's place. */
function showsInputBox(reading: LiveInterfaceReading | undefined): boolean {
	return (
		reading?.kind === 'read' && reading.surface.kind === 'main' && reading.surface.models === null
	);
}

/**
 * Whether the Agent whose screen reads as `reading` waits at its input box, where a Ctrl+C stops
 * nothing.
 */
function isAtRest(reading: LiveInterfaceReading | null): boolean {
	return reading?.kind === 'read' && reading.surface.kind === 'main' && !reading.surface.busy;
}

/**
 * The screen `last`, with what `now` says of the next Ctrl+C there: that it ends the Agent. Where
 * nothing was read before, all of `now` is.
 */
function withExitArmed(
	last: LiveInterfaceReading,
	now: LiveInterfaceReading,
): LiveInterfaceReading {
	if (last.kind !== 'read') return now;
	const isArmed = (now.kind === 'read' || now.kind === 'unknown') && now.exitArmed === true;
	return isArmed && last.exitArmed !== true ? { ...last, exitArmed: true } : last;
}

/**
 * The conversation of the Agent in one terminal, shared by the Panels that show it at once, as the
 * old and new layout of a Tab do while the new one takes over: the Session's follow of the record,
 * the conversation read from it, and, where the Session acts on Antigravity CLI's screen, its
 * reading of that screen, all of which end with the last hold, unless a view takes it on in the same
 * moment. The one the window kept as it ended before shows at once, before the Session says where
 * the Agent is, and goes on as that one, or gives way to the one the Agent is in by then. Such an
 * Agent's conversation shows before its first message, which the person can send from it, and goes on
 * showing once the Agent exited by itself, with the way to open the Agent again in it. That of one the
 * person had exit ends with it: it says nothing of that before its Panel shows the terminal. While the
 * machine it runs on is out of reach, the conversation stands as it was read last, whatever became of
 * the Agent, and takes nothing from the person until that machine is back.
 */
class WorkbenchConversationSession {
	/** Acts on the screen of the Agent in this terminal; null where nothing can. */
	readonly #act: LiveInterfaceAct | null;
	#activity: LiveConversationActivity;
	/** What the conversation shows in place of what the Agent does, once it exited; null while it runs. */
	#away: AgentAway = null;
	readonly #chunk: ConversationChunk;
	#closed = false;
	#conversation: OpenConversation | null = null;
	readonly #conversations: WorkbenchAgentConversations;
	/** Whether the Agent exited, and the way to open it again; null where nothing acts on it. */
	readonly #exit: WorkbenchAgentExit | null;
	readonly #follow: WorkbenchAgentConversationFollow;
	#holds = 0;
	readonly #interfaces: WorkbenchAgentInterfaces | undefined;
	/**
	 * Runs out where the Panel does not leave the conversation of an Agent that the person had exit,
	 * which is `over` for it then; null while there is none.
	 */
	#leaves: { over: boolean; readonly timer: ReturnType<typeof setTimeout> } | null = null;
	readonly #listeners = new Set<() => void>();
	readonly #memory: ConversationMemory;
	/** Whether its Agent is gone and the conversation over with it, of which the window keeps nothing. */
	#over = false;
	readonly #presentationId: TerminalPresentationId;
	#provider: WorkbenchConversationProvider;
	#readAgain = true;
	readonly #records: ConversationPorts['records'];
	/** The person's Ctrl+C once the Agent exited. */
	readonly #showTerminal: () => void;
	#refreshing = false;
	/** The Agent's screen as the conversation last took it. */
	#screen: LiveInterfaceReading = NO_SCREEN;
	readonly #reopening: LiveReopening = {
		elsewhere: (conversationId) => this.#reopen(conversationId),
		here: () =>
			this.#reopen(this.#conversation === null ? this.#lastHere() : this.#conversation.id),
	};
	#shown: WorkbenchConversationShown = LOCATING;
	/** Ends the stay of a conversation that shows until the next one is read; null while none does. */
	#staying: ReturnType<typeof setTimeout> | null = null;
	readonly #stopChunk: () => void;
	readonly #stopReach: () => void;
	readonly #stopReadied: () => void;
	readonly #subagents: LiveSubagentRecords;
	readonly #stopFollow: () => void;
	readonly #takes: LiveIntentsTaken;
	/** Whether the person went to the Agent's terminal from the conversation. */
	#toTerminal = false;
	#watch: { readonly watch: WorkbenchAgentInterfaceWatch; readonly stop: () => void } | null = null;
	/** The folder the conversation names its files from; undefined until the Session tells it. */
	#workspace: string | null | undefined;

	constructor(
		ports: ConversationPorts,
		chunk: ConversationChunk,
		memory: ConversationMemory,
		presentationId: TerminalPresentationId,
		start: WorkbenchConversationStart,
	) {
		const { act } = ports;
		this.#act =
			act === undefined
				? null
				: async (intent, known) => {
						const readied = this.#readyFor(intent);
						if (readied !== null) await readied;
						const reply = await act(presentationId, intent, known);
						const { outcome } = reply;
						const none = outcome.kind === 'refused' && outcome.reason === 'no-effect';
						if (none && intent.kind === 'resume') this.#forget(intent.conversationId);
						return reply;
					};
		this.#activity = start.activity;
		this.#chunk = chunk;
		this.#conversations = ports.conversations;
		this.#exit =
			this.#act === null ? null : new WorkbenchAgentExit(this.#act, () => this.#refresh());
		this.#interfaces = ports.interfaces;
		this.#records = ports.records;
		this.#showTerminal = () => ports.showTerminal(presentationId);
		this.#takes = ports.takes;
		this.#memory = memory;
		this.#presentationId = presentationId;
		this.#provider = start.provider;
		if (start.workspace !== null || start.readWorkspace === undefined) {
			this.#workspace = start.workspace;
		} else this.#findWorkspace(start.readWorkspace);
		this.#follow = ports.conversations.follow(
			presentationId,
			null,
			memory.last.get(presentationId) ?? null,
		);
		this.#subagents = {
			follow: ({ id }) => {
				const followed = this.#follow.getSnapshot();
				const provider = followed.kind === 'located' ? followed.provider : this.#provider;
				const conversationId = this.#conversation?.id ?? null;
				return subagentRecord(
					ports.conversations.follow(
						presentationId,
						{ id, provider },
						conversationId === null ? null : { conversationId, provider },
					),
				);
			},
		};
		this.#stopFollow = this.#follow.subscribe(() => this.#refresh());
		this.#stopChunk = chunk.subscribe(() => this.#refresh());
		this.#stopReach = ports.conversations.subscribeReach(() => {
			if (this.#away === null) this.#conversation?.live.setActivity(this.#observed());
			this.#refresh();
		});
		this.#stopReadied = memory.readied.subscribe(() => this.#readScreen());
		this.#openKept();
		if (this.#conversation === null) chunk.prepare();
		this.#watchScreen();
		this.#refresh();
	}

	readonly getSnapshot = (): WorkbenchConversationShown => this.#shown;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	hold(): void {
		this.#holds += 1;
		this.#over = false;
	}

	/** Ends one hold; true once none is left. */
	release(): boolean {
		this.#holds -= 1;
		return this.#holds === 0;
	}

	/** Whether it stands without a hold, as after the last one ended and no view took it on. */
	unheld(): boolean {
		return this.#holds === 0 && !this.#closed;
	}

	/** Settles once what the person sent as the Agent started again went or came back; null for none. */
	sending(): Promise<unknown> | null {
		return this.#conversation?.live.sending() ?? null;
	}

	setActivity(activity: LiveConversationActivity): void {
		this.#activity = activity;
		if (this.#away === null) this.#conversation?.live.setActivity(this.#observed());
		this.#refresh();
	}

	setProvider(provider: WorkbenchConversationProvider): void {
		if (provider === this.#provider) return;
		this.#provider = provider;
		this.#watchScreen();
		this.#refresh();
	}

	/** The Agent is gone, and its Panel shows its conversation no more. */
	setOver(): void {
		this.#over = true;
	}

	/** Whether the person went to the Agent's terminal from the conversation, or came back from it. */
	setToTerminal(toTerminal: boolean): void {
		this.#toTerminal = toTerminal;
	}

	/** Shows what the Agent took as it started, once a conversation shows. */
	showFirst(): void {
		const { first } = this.#memory;
		const messages = first.get(this.#presentationId);
		const live = this.#conversation?.live;
		if (messages === undefined || live?.getSnapshot().kind !== 'shown') return;
		first.delete(this.#presentationId);
		live.showFirst(messages);
	}

	retry(): void {
		if (this.#shown.kind === 'load-failed') {
			this.#chunk.retry();
			this.#refresh();
		} else if (this.#shown.kind === 'read-failed') {
			this.#endConversation();
			this.#refresh();
		}
	}

	close(): void {
		if (this.#closed) return;
		this.#closed = true;
		this.#exit?.reset();
		this.#stopFollow();
		this.#stopChunk();
		this.#stopReach();
		this.#stopReadied();
		this.#endLeaving();
		this.#endStay();
		const act =
			this.#toTerminal && showsInputBox(this.#watch?.watch.getSnapshot()) ? this.#act : null;
		const draft = this.#conversation?.draft;
		const held = this.#conversation?.live.agentDraft();
		if (!this.#over) this.#keep();
		this.#endConversation();
		// Whether the Agent records what nothing told the end of says whose that is once it is gone.
		const isAwaited = unrecordedIn(this.#memory, this.#presentationId).some((one) => one.returns);
		if (isAwaited) this.#memory.awaited.follow(this.#presentationId, this.#follow);
		else this.#follow.close();
		// Its Agent's input box went with it.
		if (this.#over) this.#memory.inAgentBox.delete(this.#presentationId);
		this.#endWatch();
		// Only now does the draft hold what the conversation gave back as it ended.
		if (act !== null) void draft?.handOver(act, held?.text ?? null);
		this.#listeners.clear();
	}

	/** Has the window keep the conversation that shows, for the next Panel that shows this terminal's. */
	#keep(): void {
		if (this.#conversation === null) return;
		const { elsewhere, id, keep, live, provider, workspace } = this.#conversation;
		const { kept } = this.#memory;
		const conversation = live.kept(kept.text, keep.reads());
		if (conversation === null) return;
		const sight = keep.sight.left();
		kept.keep(this.#presentationId, {
			conversation,
			elsewhere,
			id,
			provider,
			sight,
			workspace,
		});
	}

	/**
	 * Opens the conversation the window kept of this terminal's Agent, before the Session says which
	 * one that is in now, for it to show at once.
	 */
	#openKept(): void {
		const last = this.#memory.kept.take(this.#presentationId);
		const chunk = last === null ? null : this.#chunk.loaded();
		if (last === null || chunk === null || last.provider !== this.#provider) return;
		const { conversation, ...where } = last;
		this.#open(chunk, { ...where, activity: this.#observed(), kept: conversation });
	}

	/** Whether Orchbee acts on the screen of the Agent in this terminal for the person. */
	#acts(): boolean {
		return this.#act !== null && actsOn(this.#provider);
	}

	/** What the Agent does, as the Panel observes it, while it runs, which the Panel may hear later. */
	#observed(): LiveConversationActivity {
		if (this.#isOutOfReach()) return 'disconnected';
		return this.#activity === 'ended' ? 'idle' : this.#activity;
	}

	/** Whether the machine the Agent runs on is out of reach, and with it what the Agent does. */
	#isOutOfReach(): boolean {
		return this.#conversations.getReach().isAway(this.#presentationId);
	}

	/** The ID of the conversation the terminal's Agent was in last; null for none to go back to. */
	#lastHere(): string | null {
		const last = this.#memory.last.get(this.#presentationId);
		return last?.provider === this.#provider ? last.conversationId : null;
	}

	#setLast(conversationId: string | null): void {
		const { last } = this.#memory;
		const provider = this.#provider;
		if (conversationId === null) last.delete(this.#presentationId);
		else last.set(this.#presentationId, { conversationId, provider });
		// What the device kept of the Panel went with its Agent.
		if (this.#over) return;
		this.#records?.keepConversation(this.#presentationId, provider, conversationId);
	}

	/** The Agent has no conversation with this ID any more, so there is no way back to it. */
	#forget(conversationId: string): void {
		if (this.#lastHere() !== conversationId) return;
		this.#setLast(null);
		this.#refresh();
	}

	#reopen(conversationId: string | null): Promise<LiveActResult> {
		return this.#exit?.open(this.#provider, conversationId) ?? Promise.resolve(UNSUPPORTED);
	}

	/** Reads the Agent's screen while Orchbee acts on it, and not otherwise. */
	#watchScreen(): void {
		if (this.#closed) return;
		const interfaces = this.#interfaces;
		if (!this.#acts() || interfaces === undefined) {
			this.#endWatch();
			return;
		}
		if (this.#watch !== null) return;
		const watch = interfaces.watch(this.#presentationId);
		const stop = watch.subscribe(() => this.#readScreen());
		this.#watch = { stop, watch };
		this.#readScreen();
	}

	/** Has the conversation read the Agent's screen as it is now, or look whether an Agent runs again. */
	#readScreen(): void {
		const watched = this.#watch;
		if (this.#away !== null) this.#refresh();
		else if (watched !== null) {
			const screen = watched.watch.getSnapshot();
			if (screen.kind === 'none' && this.#isLeaving()) return;
			// What the Agent draws for the size its terminal has beneath the conversation counts only as
			// far as it says that the next Ctrl+C ends the Agent.
			const isResized = this.#memory.readied.isResized(this.#presentationId);
			this.#setScreen(isResized ? withExitArmed(this.#screen, screen) : screen);
		}
	}

	#setScreen(screen: LiveInterfaceReading): void {
		this.#screen = screen;
		this.#conversation?.live.setInterface(screen);
	}

	/**
	 * Notes what the person's `intent` means for the Agent, and has its terminal stand ready beneath the
	 * conversation where it may exit by that, or by their next Ctrl+C. The intent may go to the Agent
	 * once what this returns settles, or at once for null. An Agent that asks whether to trust its
	 * folder has drawn no conversation yet, so it exits as it stands.
	 */
	#readyFor(intent: LiveInterfaceIntent): Promise<void> | null {
		const presentationId = this.#presentationId;
		const { exits, readied } = this.#memory;
		const screen = this.#watch?.watch.getSnapshot() ?? null;
		if (!exits.goes(presentationId, intent, screen)) {
			readied.end(presentationId);
			return null;
		}
		if (intent.kind === 'trust') return null;
		if (intent.kind !== 'control-c' || intent.again) return readied.ready(presentationId);
		if (isAtRest(screen)) void readied.ready(presentationId);
		return null;
	}

	#endWatch(): void {
		const watched = this.#watch;
		this.#watch = null;
		if (watched === null) return;
		watched.stop();
		watched.watch.close();
		this.#setScreen(NO_SCREEN);
	}

	/** Finds the folder the conversation names its files from, and opens it then, also without one. */
	#findWorkspace(read: () => Promise<string | null>): void {
		const found = (workspace: string | null): void => {
			this.#workspace = workspace;
			this.#refresh();
		};
		read().then(found, () => found(null));
	}

	#refresh(): void {
		// Reading on can tell this session again before it returns.
		if (this.#closed || this.#refreshing) return;
		this.#refreshing = true;
		try {
			const shown = this.#take();
			const comes = shown.kind === 'locating' || shown.kind === 'opening';
			this.#show(comes && this.#isOutOfReach() ? DISCONNECTED : shown);
		} finally {
			this.#refreshing = false;
		}
	}

	/** Whether the Agent is away from its conversation now; null while it is there, or none has run yet. */
	#lookAway(followed: WorkbenchAgentConversationState): AgentAway {
		if (!this.#acts()) {
			this.#exit?.reset();
			return null;
		}
		const watch = this.#watch?.watch;
		// The one of a conversation that is open here ran here, whatever the Panel observes by now.
		const ran = followed.kind !== 'locating' && this.#conversation !== null;
		return (
			this.#exit?.look(followed, {
				left: ran || this.#activity === 'ended',
				screen: watch?.getSnapshot() ?? null,
				starts: startsNow(watch?.getStart() ?? null),
			}) ?? null
		);
	}

	/**
	 * Whether the conversation stays as it is now that its Agent is gone, since the person had that exit
	 * and the Panel is about to show the terminal; false once it did not for a while.
	 */
	#isLeaving(): boolean {
		if (this.#shown.kind !== 'shown' || !this.#memory.exits.has(this.#presentationId)) return false;
		this.#leaves ??= {
			over: false,
			timer: setTimeout(() => {
				if (this.#leaves !== null) this.#leaves.over = true;
				this.#readScreen();
				this.#refresh();
			}, LEAVES_MS),
		};
		return !this.#leaves.over;
	}

	#endLeaving(): void {
		if (this.#leaves !== null) clearTimeout(this.#leaves.timer);
		this.#leaves = null;
	}

	/** Whether the conversation to show is the one the Session names, as where none is open here yet. */
	#showsLocated(followed: WorkbenchAgentConversationState): boolean {
		return (
			followed.kind === 'located' &&
			!followed.unreadable &&
			(this.#conversation === null || this.#conversation.id === followed.conversationId)
		);
	}

	#take(): WorkbenchConversationShown {
		const followed = this.#follow.getSnapshot();
		// Until the Session says where the Agent is, only what the window kept can show.
		if (followed.kind === 'locating' && this.#conversation === null) return LOCATING;
		const was = this.#away;
		const away = this.#lookAway(followed);
		if (away === null) this.#endLeaving();
		else if (away === 'ended' && was === null && this.#isLeaving()) return this.#shown;
		this.#away = away;
		if (away !== null && !this.#showsLocated(followed)) return this.#takeAway(away, was);
		if (followed.kind === 'locating') return this.#takeKept();
		const absence = followed.kind === 'absent' ? followed.reason : null;
		const deleted = absence === 'deleted';
		// The Agent has no conversation yet, or none any more, and takes its first message from this one,
		// or asks something before it opens the one it comes back to.
		const fresh = this.#acts() && (deleted || absence === 'not-started' || absence === 'returning');
		if (followed.kind !== 'located' && !fresh) {
			this.#endConversation();
			if (absence === 'returning') return OPENING;
			return followed.kind === 'absent' ? followed : UNAVAILABLE;
		}
		if (followed.kind === 'located' && followed.unreadable) {
			this.#endConversation();
			return UNREADABLE;
		}
		const id = followed.kind === 'located' ? followed.conversationId : null;
		if (deleted) this.#setLast(null);
		else if (id !== null && this.#acts()) this.#setLast(id);
		this.#leaveFor(id, deleted);
		const chunk = this.#chunk.loaded();
		if (chunk === null) return this.#chunk.failed ? LOAD_FAILED : OPENING;
		let conversation = this.#conversation;
		if (conversation !== null && away !== null) this.#leave(conversation, away, was);
		// The Agent runs again, and the conversation goes on with it.
		else if (conversation !== null && was !== null) {
			this.#readScreen();
			conversation.live.setActivity(this.#observed());
		}
		if (conversation === null) {
			if (this.#workspace === undefined) return OPENING;
			if (followed.kind === 'located' && followed.forkedFrom !== null) {
				noteForked(
					this.#memory,
					conversationKey(this.#presentationId, followed.forkedFrom),
					conversationKey(this.#presentationId, id),
				);
			}
			conversation = this.#open(chunk, {
				activity: this.#isOutOfReach() ? 'disconnected' : (away ?? this.#observed()),
				elsewhere: null,
				id,
				kept: null,
				provider: followed.kind === 'located' ? followed.provider : 'antigravity',
				sight: null,
				workspace: this.#workspace,
			});
			if (away === null) this.#readScreen();
			else conversation.live.setInterface(NO_SCREEN);
		}
		// While the Session finds the file again, the conversation read so far stays.
		if (followed.kind === 'located' && followed.record !== null) {
			conversation.live.update(followed.conversationId, followed.record);
		}
		const reading = conversation.live.getSnapshot();
		if (reading.kind === 'failed') {
			// A record that fails to read is read once more by itself before the failure shows, as
			// one caught mid-write reads whole a moment later.
			if (!this.#readAgain) return away === null ? READ_FAILED : this.#takeAway(away, was);
			this.#readAgain = false;
			this.#endConversation();
			return this.#take();
		}
		if (reading.kind === 'opening') return OPENING;
		this.#readAgain = true;
		this.showFirst();
		// Nobody writes here while the Agent is away, so that another one has it open is no matter yet.
		conversation.elsewhere =
			followed.kind === 'located' && away === null ? followed.alsoOpenIn : null;
		return this.#shownAs(conversation, reading.feed, chunk.module);
	}

	/** Opens a conversation for this terminal, which nothing shows or reads yet. */
	#open(
		{ module, reader }: LoadedChunk,
		{ activity, elsewhere, id, kept, provider, sight, workspace }: ConversationToOpen,
	): OpenConversation {
		const { commands, endings, inAgentBox, models, rewinds, turnEnds, views } = this.#memory;
		const key = conversationKey(this.#presentationId, id);
		const draft = new WorkbenchConversationDraft(this.#memory, this.#presentationId, key);
		const run = commands.get(key) ?? [];
		// What ran before a first message is this conversation's, or none's that shows again.
		commands.delete(conversationKey(this.#presentationId, null));
		this.#memory.awaited.end(this.#presentationId);
		let opened: OpenConversation | null = null;
		/** Its key as it goes on: that of the conversation its first message started, once it did. */
		const keyNow = (): string =>
			conversationKey(this.#presentationId, opened === null ? id : opened.id);
		const live = module.openLiveConversation({
			act: this.#act,
			activity,
			commands: run,
			context: { id, workspace },
			endings: endings.get(key) ?? [],
			handBack: (text) => draft.putBefore(text),
			inAgentBox: inAgentBox.get(this.#presentationId) ?? null,
			kept,
			models: models.get(provider) ?? null,
			noteCommands: (ran) => {
				commands.set(keyNow(), ran);
				// The Agent went before the conversation closed, or what was still being typed for it did.
				if (this.#over) forgetUnrecorded(this.#memory, this.#presentationId);
			},
			noteEnding: (ending) => {
				const others = (endings.get(keyNow()) ?? []).filter(({ turn }) => turn !== ending.turn);
				endings.set(keyNow(), [...others, ending]);
			},
			noteModels: (known) => {
				models.set(provider, known);
			},
			noteRewind: (rewind) => {
				rewinds.set(keyNow(), [...(rewinds.get(keyNow()) ?? []), rewind]);
			},
			noteTurnEnd: (turn, at) => {
				turnEnds.set(keyNow(), new Map([...(turnEnds.get(keyNow()) ?? []), [turn, at]]));
			},
			reader,
			rewinds: rewinds.get(key) ?? [],
			showTerminal: this.#showTerminal,
			source: provider,
			subagents: this.#subagents,
			takes: this.#takes,
			turnEnds: turnEnds.get(key) ?? new Map(),
		});
		opened = {
			draft,
			elsewhere,
			id,
			keep: new ConversationViewKeeping(views, key, sight),
			live,
			provider,
			stop: live.subscribe(() => this.#refresh()),
			workspace,
		};
		this.#conversation = opened;
		return opened;
	}

	/** What shows until the Session says where the Agent is: the conversation the window kept. */
	#takeKept(): WorkbenchConversationShown {
		const conversation = this.#conversation;
		const module = this.#chunk.loaded()?.module;
		const reading = conversation?.live.getSnapshot();
		return conversation === null || module === undefined || reading?.kind !== 'shown'
			? LOCATING
			: this.#shownAs(conversation, reading.feed, module);
	}

	/** Has an open conversation show that its Agent is `away`, whose screen is nobody's then. */
	#leave(
		{ live }: OpenConversation,
		away: LiveConversationActivity,
		was: LiveConversationActivity | null,
	): void {
		if (was === null) live.setInterface(NO_SCREEN);
		live.setActivity(this.#isOutOfReach() ? 'disconnected' : away);
	}

	/**
	 * What shows while the Agent is not in the conversation that is open here: that one as it was, for
	 * the person to read and go on with, and with none open that the Agent exited or comes.
	 */
	#takeAway(
		away: LiveConversationActivity,
		was: LiveConversationActivity | null,
	): WorkbenchConversationShown {
		const chunk = this.#chunk.loaded();
		if (chunk === null) return this.#chunk.failed ? LOAD_FAILED : OPENING;
		const { module } = chunk;
		const conversation = this.#conversation;
		const reading = conversation?.live.getSnapshot();
		if (conversation !== null && reading?.kind === 'shown') {
			this.#leave(conversation, away, was);
			conversation.elsewhere = null;
			this.showFirst();
			return this.#shownAs(conversation, reading.feed, module);
		}
		this.#endConversation();
		// Its input box went with it.
		this.#memory.inAgentBox.delete(this.#presentationId);
		forgetUnrecorded(this.#memory, this.#presentationId);
		const conversationId = this.#lastHere();
		const opening = away === 'opening';
		const shown = this.#shown;
		return shown.kind === 'exited' &&
			shown.conversationId === conversationId &&
			shown.opening === opening
			? shown
			: {
					conversationId,
					kind: 'exited',
					module,
					opening,
					reopening: this.#reopening,
					showTerminal: this.#showTerminal,
				};
	}

	#shownAs(
		conversation: OpenConversation,
		feed: LiveConversationFeed,
		module: AgentConversationLiveModule,
	): WorkbenchConversationShown {
		const { draft, elsewhere, id, keep, live } = conversation;
		const previous = id === null ? this.#lastHere() : null;
		const reopening = this.#acts() ? this.#reopening : null;
		const shown = this.#shown;
		return shown.kind === 'shown' &&
			shown.conversation === live &&
			shown.elsewhere === elsewhere &&
			shown.feed === feed &&
			shown.previous === previous &&
			shown.reopening === reopening
			? shown
			: {
					conversation: live,
					draft,
					elsewhere,
					feed,
					keep,
					kind: 'shown',
					module,
					previous,
					reopening,
					subagents: this.#subagents,
				};
	}

	/**
	 * Ends the conversation read now where the Agent is in the conversation `id` instead. What the
	 * person typed and has not sent goes along where they went there from it or `deleted` it, and
	 * stays with its conversation where the Agent went from its terminal.
	 */
	#leaveFor(id: string | null, deleted: boolean): void {
		const current = this.#conversation;
		if (current === null || current.id === id) return;
		const arrived = deleted || current.live.leaving() || this.#exit?.opens === true;
		// The conversation shown before the first message goes on in the record that message starts.
		const started = !arrived && current.id === null && this.#acts();
		if (arrived || started) {
			current.draft.moveTo(conversationKey(this.#presentationId, id), arrived);
		}
		if (started) {
			current.keep.moveTo(conversationKey(this.#presentationId, id));
			current.id = id;
		} else this.#endConversation();
		if (deleted) this.#memory.commands.delete(conversationKey(this.#presentationId, current.id));
	}

	#endConversation(): void {
		const conversation = this.#conversation;
		const held = conversation?.live.agentDraft();
		this.#conversation = null;
		if (conversation === null) return;
		const { inAgentBox } = this.#memory;
		if (typeof held?.text === 'string') inAgentBox.set(this.#presentationId, held.text);
		else if (held !== undefined) inAgentBox.delete(this.#presentationId);
		conversation.stop();
		conversation.live.dispose();
	}

	/**
	 * Has the Panel show `shown`. A conversation another one follows stays until that one is read, or
	 * until that takes long enough to say so: most are there in a moment, a copy with the same words,
	 * and an empty page between the two would only flash.
	 */
	#show(shown: WorkbenchConversationShown): void {
		if (shown.kind === 'opening' && this.#shown.kind === 'shown') {
			this.#staying ??= setTimeout(() => {
				this.#endStay();
				this.#tell(shown);
			}, CONVERSATION_COMES_MS);
			return;
		}
		this.#endStay();
		this.#tell(shown);
	}

	#endStay(): void {
		if (this.#staying !== null) clearTimeout(this.#staying);
		this.#staying = null;
	}

	#tell(shown: WorkbenchConversationShown): void {
		if (shown === this.#shown) return;
		this.#shown = shown;
		for (const listener of this.#listeners) listener();
	}
}

/**
 * The window's conversations of the Agents in its terminals, each read only while a Panel shows it:
 * nothing follows, reads or runs for one that does not, except until a message the person sent there
 * has gone, and until the Session names a record of one whose Agent had none yet. Of those shown last
 * the window keeps what it had read, as much as `WorkbenchKeptConversations` says and in memory only,
 * so that one shows again at once as the person left it, and what came since is read into it. What the
 * person typed in a conversation's input box and has not sent stays in the window's memory until they
 * send it, as long as the window lasts; the commands run in each conversation, whose output no record
 * holds, the messages the record had no copy of, and where the person reads each of those shown last,
 * and what they opened there, stay too. Which conversation each terminal's Agent was in last outlasts
 * the window on this device.
 */
export class WorkbenchConversationSessions {
	readonly #chunk = new ConversationChunk();
	readonly #memory: ConversationMemory = {
		awaited: new WorkbenchAwaitedRecords(),
		commands: new Map(),
		drafts: new Map(),
		endings: new Map(),
		exits: new WorkbenchAskedExits(),
		first: new Map(),
		handed: new Map(),
		inAgentBox: new Map(),
		kept: new WorkbenchKeptConversations(),
		last: new Map(),
		leaving: new Map(),
		models: new Map(),
		readied: new WorkbenchReadiedTerminals(),
		returned: new Map(),
		rewinds: new Map(),
		turnEnds: new Map(),
		views: new Map(),
	};
	readonly #ports: ConversationPorts;
	/** The terminals that their Panels have stand beneath the conversations they show. */
	readonly readied = this.#memory.readied;
	readonly #sessions = new Map<string, WorkbenchConversationSession>();
	readonly #views: ConversationPanelViews | undefined;

	/**
	 * `act` carries out what the person does in a conversation on its Agent's screen, with the
	 * intents beyond its usual ones that `takes` names, and `interfaces` reads what that screen asks
	 * of them, where the Session serves each. `views` keeps which conversation each terminal's Agent was
	 * in last for the windows after this one, and has a Panel go back to its terminal.
	 */
	constructor(
		conversations: WorkbenchAgentConversations,
		act: AgentInterfaceAct | undefined,
		interfaces: WorkbenchAgentInterfaces | undefined,
		takes: LiveIntentsTaken = TAKES_NOTHING_MORE,
		views?: ConversationPanelViews,
	) {
		const records = views?.records;
		const showTerminal = (presentationId: string): void => {
			this.over(presentationId);
			views?.leaveConversation(presentationId);
		};
		this.#ports = { act, conversations, interfaces, records, showTerminal, takes };
		this.#views = views;
		for (const [presentationId, { agent, conversationId }] of records?.panels ?? []) {
			if (conversationId === null) continue;
			this.#memory.last.set(presentationId, { conversationId, provider: agent });
		}
	}

	/** Holds the conversation of the Agent in one of a Panel's terminals. */
	hold(
		presentationId: TerminalPresentationId,
		start: WorkbenchConversationStart,
	): WorkbenchConversationHold {
		let session = this.#sessions.get(presentationId);
		if (session === undefined) {
			session = new WorkbenchConversationSession(
				this.#ports,
				this.#chunk,
				this.#memory,
				presentationId,
				start,
			);
			this.#sessions.set(presentationId, session);
		}
		const held = session;
		held.hold();
		/** Ends the conversation unless a view holds it, once no message waits in it, or it is `late`. */
		const end = (late: boolean): void => {
			if (!held.unheld()) return;
			const sending = late ? null : held.sending();
			if (sending !== null) {
				const timer = setTimeout(() => end(true), SENDING_MS);
				void sending.then(() => {
					clearTimeout(timer);
					end(false);
				});
				return;
			}
			held.close();
			if (this.#sessions.get(presentationId) === held) this.#sessions.delete(presentationId);
		};
		let released = false;
		return {
			getSnapshot: held.getSnapshot,
			release: () => {
				if (released) return;
				released = true;
				if (!held.release()) return;
				// A view that takes over from this one in the same moment, as a conversation does from
				// the page its Agent started on, goes on with it as it stands.
				queueMicrotask(() => end(false));
			},
			retry: () => held.retry(),
			setActivity: (next) => held.setActivity(next),
			setProvider: (next) => held.setProvider(next),
			subscribe: held.subscribe,
		};
	}

	/**
	 * Whether the conversation of this Agent can go on showing once it exited, for it to open again, as
	 * it does unless the person had it exit.
	 */
	outlives(provider: WorkbenchConversationProvider): boolean {
		return this.#ports.act !== undefined && actsOn(provider);
	}

	/** Whether the Agent that is gone from this terminal now is so because the person had it exit. */
	exitAsked(presentationId: string): boolean {
		return this.#memory.exits.has(presentationId);
	}

	/**
	 * The Agent is gone from this terminal and its conversation shows no more, so the next one there
	 * starts with nothing of it in sight.
	 */
	over(presentationId: string): void {
		forgetUnrecorded(this.#memory, presentationId);
		this.#memory.kept.forget(presentationId);
		this.#memory.readied.end(presentationId);
		this.#sessions.get(presentationId)?.setOver();
	}

	/**
	 * What the conversation in a terminal that a view holds shows now, for a view that takes it over to
	 * show from its first frame; null where none holds it.
	 */
	peek(presentationId: TerminalPresentationId): WorkbenchConversationShown | null {
		return this.#sessions.get(presentationId)?.getSnapshot() ?? null;
	}

	/**
	 * The person switched the Panel of a terminal between its Agent's conversation and the terminal,
	 * where what they typed and have not sent goes along with them into the Agent's own input box.
	 */
	switched(presentationId: string, toTerminal: boolean): void {
		this.#memory.readied.end(presentationId);
		this.#sessions.get(presentationId)?.setToTerminal(toTerminal);
	}

	/**
	 * Gives the conversation that next shows in a terminal a message that came back before it showed,
	 * as the first message of its Agent's start that the Agent did not take.
	 */
	returnMessage(presentationId: TerminalPresentationId, message: LiveReturnedMessage): void {
		this.#memory.returned.set(presentationId, message);
	}

	/**
	 * The Agent that started in a terminal took its first message and exited before its conversation
	 * held that, which the conversation goes on showing there now gives back.
	 */
	exitedAtStart(presentationId: TerminalPresentationId, message: LiveReturnedMessage): void {
		this.returnMessage(presentationId, message);
		this.#views?.exitedAtStart(presentationId);
	}

	/**
	 * Gives the conversation that shows in a terminal, or shows there next, the `messages` that its Agent
	 * took as it started, where its record may not hold them.
	 */
	showFirst(presentationId: TerminalPresentationId, messages: readonly LiveFirstMessage[]): void {
		this.#memory.first.set(presentationId, messages);
		this.#sessions.get(presentationId)?.showFirst();
	}

	/**
	 * Gives the conversation that next shows in a terminal what the person typed and has not sent on
	 * the page its Agent started from, for its input box to show after what its draft holds, in place of
	 * what an earlier call gave that no conversation took yet.
	 */
	handDraft(presentationId: TerminalPresentationId, text: string): void {
		if (text === '') this.#memory.handed.delete(presentationId);
		else this.#memory.handed.set(presentationId, text);
	}

	/** Drops what is kept of the conversations in terminals that do not stand any more. */
	retain(stands: (presentationId: string) => boolean): void {
		this.#memory.kept.retain(stands);
	}

	dispose(): void {
		for (const session of this.#sessions.values()) session.close();
		this.#sessions.clear();
		for (const remembered of Object.values(this.#memory)) remembered.clear();
		this.#chunk.dispose();
	}
}
