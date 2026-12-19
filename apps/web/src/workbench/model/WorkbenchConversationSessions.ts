import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import {
	loadAgentConversationLive,
	type AgentConversationLiveModule,
	type LiveConversation,
	type LiveConversationActivity,
	type LiveConversationDraft,
	type LiveConversationFeed,
	type LiveIntentsTaken,
	type LiveInterfaceAct,
	type LiveRecordFollow,
	type LiveRecordState,
	type LiveReturnedMessage,
	type LiveSubagentRecords,
} from '../../agent-conversation-live';
import type { ConversationViewKeep, ConversationViewMemory } from '../../agent-conversation-view';
import type {
	WorkbenchAgentConversationFollow,
	WorkbenchAgentConversationState,
	WorkbenchAgentConversations,
	WorkbenchAgentInterfaces,
	WorkbenchAgentInterfaceWatch,
	WorkbenchConversationAbsence,
	WorkbenchConversationProvider,
} from '../types/workbench-agent-conversations';
import type { WorkbenchAuthority } from '../types/workbench-authority';

/** What carries out the person's intents on the screens of the Agents in the Session's terminals. */
type AgentInterfaceAct = NonNullable<WorkbenchAuthority['actOnAgentInterface']>;

/** What a Panel shows of the conversation of the Agent in its main terminal. */
export type WorkbenchConversationShown =
	| { readonly kind: 'locating' }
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
	| {
			readonly kind: 'shown';
			/** Whether the person went to it from the conversation that showed before. */
			readonly arrived: boolean;
			readonly conversation: LiveConversation;
			/** What the person typed in the conversation's input box and has not sent. */
			readonly draft: LiveConversationDraft;
			readonly feed: LiveConversationFeed;
			/** Where the conversation's views keep where the person reads it. */
			readonly keep: ConversationViewKeep;
			readonly module: AgentConversationLiveModule;
			/** The ID of the conversation before this one, to go back to while this one is empty; null for none. */
			readonly previous: string | null;
			readonly subagents: LiveSubagentRecords;
	  };

/** One Panel's hold of its conversation, which ends with `release`. */
export interface WorkbenchConversationHold {
	readonly getSnapshot: () => WorkbenchConversationShown;
	readonly subscribe: (listener: () => void) => () => void;
	setActivity(activity: LiveConversationActivity): void;
	/** The Agent that runs in the terminal now, as the Panel observes it. */
	setProvider(provider: WorkbenchConversationProvider): void;
	/** Leaves a line in the conversation that a screen it does not show was dealt with in the terminal. */
	noteHandledInTerminal(): void;
	/** Reads or loads again after a failure. */
	retry(): void;
	release(): void;
}

const LOCATING: WorkbenchConversationShown = { kind: 'locating' };
const UNAVAILABLE: WorkbenchConversationShown = { kind: 'unavailable' };
const UNREADABLE: WorkbenchConversationShown = { kind: 'unreadable' };
const OPENING: WorkbenchConversationShown = { kind: 'opening' };
const LOAD_FAILED: WorkbenchConversationShown = { kind: 'load-failed' };
const READ_FAILED: WorkbenchConversationShown = { kind: 'read-failed' };

/** The chunk that shows conversations, loaded once for the window when a conversation first shows. */
class ConversationChunk {
	#failed = false;
	readonly #listeners = new Set<() => void>();
	#loading = false;
	#module: AgentConversationLiveModule | null = null;

	get failed(): boolean {
		return this.#failed;
	}

	/** The chunk, loading it the first time; null until it loads. */
	module(): AgentConversationLiveModule | null {
		if (this.#module === null && !this.#loading && !this.#failed) this.#load();
		return this.#module;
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

	#load(): void {
		this.#loading = true;
		loadAgentConversationLive().then(
			(module) => {
				this.#loading = false;
				this.#module = module;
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
 * it is there again when one does. It is in memory only: nothing stores it, and it goes with the window.
 */
interface ConversationMemory {
	/**
	 * What the person typed in each conversation's input box and has not sent, by
	 * `conversationKey`.
	 */
	readonly drafts: Map<string, string>;
	/**
	 * What the person typed and has not sent on the page each terminal's Agent started from, which
	 * the conversation that next shows there takes into its draft.
	 */
	readonly handed: Map<TerminalPresentationId, string>;
	/** The ID of the last conversation seen in each terminal whose Agent can be sent back to it. */
	readonly last: Map<TerminalPresentationId, string>;
	/** A message that came back in each terminal before its conversation showed, until one takes it. */
	readonly returned: Map<TerminalPresentationId, LiveReturnedMessage>;
	/**
	 * What the views of the conversations shown last remember of where the person reads each, by
	 * `conversationKey`, the latest last.
	 */
	readonly views: Map<string, ConversationViewMemory>;
}

/** How many conversations' views the window remembers where the person reads them. */
const VIEWS_KEPT = 64;

/** The key of the conversation `id` in a terminal, or of its conversation before one. */
function conversationKey(presentationId: TerminalPresentationId, id: string | null): string {
	return id === null ? `${presentationId}\n` : `${presentationId}\n${id}`;
}

/** `first`, a blank line, and `rest`, or whichever of them is not empty. */
function joined(first: string, rest: string): string {
	return first === '' || rest === '' ? first + rest : `${first}\n\n${rest}`;
}

/** The draft of one conversation's input box, which can go along to another conversation. */
class ConversationDraft implements LiveConversationDraft {
	/** What the draft this one went along to held already and the input box does not show. */
	#before = '';
	#key: string;
	readonly #memory: ConversationMemory;
	readonly #presentationId: TerminalPresentationId;

	constructor(memory: ConversationMemory, presentationId: TerminalPresentationId, key: string) {
		this.#memory = memory;
		this.#presentationId = presentationId;
		this.#key = key;
	}

	takeReturned(): LiveReturnedMessage | null {
		const { returned } = this.#memory;
		const message = returned.get(this.#presentationId) ?? null;
		returned.delete(this.#presentationId);
		return message;
	}

	read(): string {
		// An input box that shows all of it writes all of it.
		this.#before = '';
		// What the person typed on the page the Agent started from goes after what the draft held.
		const { drafts, handed } = this.#memory;
		const typed = handed.get(this.#presentationId);
		if (typed !== undefined) {
			handed.delete(this.#presentationId);
			this.write(joined(drafts.get(this.#key) ?? '', typed));
		}
		return drafts.get(this.#key) ?? '';
	}

	write(text: string): void {
		const whole = joined(this.#before, text);
		if (whole === '') this.#memory.drafts.delete(this.#key);
		else this.#memory.drafts.set(this.#key, whole);
	}

	/** Goes on as the draft `key` names, after what that one holds, as does what is written later. */
	moveTo(key: string): void {
		const text = this.read();
		const { drafts } = this.#memory;
		drafts.delete(this.#key);
		this.#key = key;
		this.#before = drafts.get(key) ?? '';
		this.write(text);
	}
}

/**
 * Where the views of one conversation keep where the person reads it, which stays with the
 * conversation that the conversation before the Agent's first message goes on as.
 */
class ConversationViewKeeping implements ConversationViewKeep {
	#key: string;
	readonly #views: Map<string, ConversationViewMemory>;

	constructor(views: Map<string, ConversationViewMemory>, key: string) {
		this.#views = views;
		this.#key = key;
	}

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

	/** Goes on as the conversation `key` names. */
	moveTo(key: string): void {
		const views = this.#views;
		const memory = views.get(this.#key);
		views.delete(this.#key);
		this.#key = key;
		if (memory !== undefined) views.set(key, memory);
	}
}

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
	/** Whether the person went to it from the conversation that showed before. */
	readonly arrived: boolean;
	/** Its draft, which a view gone with the conversation still writes as the view goes. */
	readonly draft: ConversationDraft;
	readonly keep: ConversationViewKeeping;
	readonly live: LiveConversation;
	readonly stop: () => void;
}

/** The Ports a Panel's conversation takes from the window, each absent where its Session lacks it. */
interface ConversationPorts {
	readonly act: AgentInterfaceAct | undefined;
	readonly conversations: WorkbenchAgentConversations;
	readonly interfaces: WorkbenchAgentInterfaces | undefined;
	/** What `act` takes beyond the intents it always does. */
	readonly takes: LiveIntentsTaken;
}

const TAKES_NOTHING_MORE: LiveIntentsTaken = {
	clearInput: false,
	closePage: false,
	commands: false,
	sideQuestions: false,
	trust: false,
};

/**
 * The conversation of the Agent in one terminal, shared by the Panels that show it at once, as the
 * old and new layout of a Tab do while the new one takes over: the Session's follow of the record,
 * the conversation read from it, and, where the Session acts on Antigravity CLI's screen, its
 * reading of that screen, all of which end with the last hold, unless a view takes it on in the same
 * moment. Such an Agent's conversation shows before its first message, which the person can send
 * from it.
 */
class WorkbenchConversationSession {
	/** Acts on the screen of the Agent in this terminal; null where nothing can. */
	readonly #act: LiveInterfaceAct | null;
	#activity: LiveConversationActivity;
	readonly #chunk: ConversationChunk;
	#closed = false;
	#conversation: OpenConversation | null = null;
	readonly #follow: WorkbenchAgentConversationFollow;
	#holds = 0;
	readonly #interfaces: WorkbenchAgentInterfaces | undefined;
	readonly #listeners = new Set<() => void>();
	readonly #memory: ConversationMemory;
	readonly #presentationId: TerminalPresentationId;
	#provider: WorkbenchConversationProvider;
	#readAgain = true;
	#refreshing = false;
	#shown: WorkbenchConversationShown = LOCATING;
	readonly #stopChunk: () => void;
	readonly #subagents: LiveSubagentRecords;
	readonly #stopFollow: () => void;
	readonly #takes: LiveIntentsTaken;
	#watch: { readonly watch: WorkbenchAgentInterfaceWatch; readonly stop: () => void } | null = null;
	readonly #workspace: string | null;

	constructor(
		ports: ConversationPorts,
		chunk: ConversationChunk,
		memory: ConversationMemory,
		presentationId: TerminalPresentationId,
		start: {
			readonly activity: LiveConversationActivity;
			readonly provider: WorkbenchConversationProvider;
			readonly workspace: string | null;
		},
	) {
		const { act } = ports;
		this.#act = act === undefined ? null : (intent) => act(presentationId, intent);
		this.#activity = start.activity;
		this.#chunk = chunk;
		this.#interfaces = ports.interfaces;
		this.#takes = ports.takes;
		this.#memory = memory;
		this.#presentationId = presentationId;
		this.#provider = start.provider;
		this.#workspace = start.workspace;
		this.#follow = ports.conversations.follow(presentationId, null);
		this.#subagents = {
			follow: ({ id }) => {
				const followed = this.#follow.getSnapshot();
				const provider = followed.kind === 'located' ? followed.provider : this.#provider;
				return subagentRecord(ports.conversations.follow(presentationId, { id, provider }));
			},
		};
		this.#stopFollow = this.#follow.subscribe(() => this.#refresh());
		this.#stopChunk = chunk.subscribe(() => this.#refresh());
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

	setActivity(activity: LiveConversationActivity): void {
		this.#activity = activity;
		this.#conversation?.live.setActivity(activity);
	}

	setProvider(provider: WorkbenchConversationProvider): void {
		if (provider === this.#provider) return;
		this.#provider = provider;
		this.#watchScreen();
		this.#refresh();
	}

	noteHandledInTerminal(): void {
		this.#conversation?.live.noteHandledInTerminal();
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
		this.#stopFollow();
		this.#stopChunk();
		this.#follow.close();
		this.#endWatch();
		this.#endConversation();
		this.#listeners.clear();
	}

	/** Whether Orchbee acts on the screen of the Agent in this terminal for the person. */
	#acts(): boolean {
		return this.#act !== null && this.#provider === 'antigravity';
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
		const stop = watch.subscribe(() => this.#conversation?.live.setInterface(watch.getSnapshot()));
		this.#watch = { stop, watch };
		this.#conversation?.live.setInterface(watch.getSnapshot());
	}

	#endWatch(): void {
		const watched = this.#watch;
		this.#watch = null;
		if (watched === null) return;
		watched.stop();
		watched.watch.close();
		this.#conversation?.live.setInterface({ kind: 'none' });
	}

	#refresh(): void {
		// Reading on can tell this session again before it returns.
		if (this.#closed || this.#refreshing) return;
		this.#refreshing = true;
		try {
			this.#show(this.#take());
		} finally {
			this.#refreshing = false;
		}
	}

	#take(): WorkbenchConversationShown {
		const followed = this.#follow.getSnapshot();
		// The Agent has no conversation yet, and takes its first message from this one.
		const fresh = followed.kind === 'absent' && followed.reason === 'not-started' && this.#acts();
		if (followed.kind !== 'located' && !fresh) {
			this.#endConversation();
			if (followed.kind === 'absent') return followed;
			return followed.kind === 'locating' ? LOCATING : UNAVAILABLE;
		}
		if (followed.kind === 'located' && followed.unreadable) {
			this.#endConversation();
			return UNREADABLE;
		}
		const id = followed.kind === 'located' ? followed.conversationId : null;
		const { last } = this.#memory;
		if (id !== null && this.#acts()) last.set(this.#presentationId, id);
		const arrived = this.#leaveFor(id);
		const module = this.#chunk.module();
		if (module === null) return this.#chunk.failed ? LOAD_FAILED : OPENING;
		let conversation = this.#conversation;
		if (conversation === null) {
			const live = module.openLiveConversation({
				act: this.#act,
				activity: this.#activity,
				context: { id, workspace: this.#workspace },
				source: followed.kind === 'located' ? followed.provider : 'antigravity',
				subagents: this.#subagents,
				takes: this.#takes,
			});
			conversation = {
				arrived,
				draft: new ConversationDraft(
					this.#memory,
					this.#presentationId,
					conversationKey(this.#presentationId, id),
				),
				id,
				keep: new ConversationViewKeeping(
					this.#memory.views,
					conversationKey(this.#presentationId, id),
				),
				live,
				stop: live.subscribe(() => this.#refresh()),
			};
			this.#conversation = conversation;
			const watched = this.#watch;
			if (watched !== null) live.setInterface(watched.watch.getSnapshot());
		}
		// While the Session finds the file again, the conversation read so far stays.
		if (followed.kind === 'located' && followed.record !== null) {
			conversation.live.update(followed.record);
		}
		const reading = conversation.live.getSnapshot();
		if (reading.kind === 'failed') {
			// A record that fails to read is read once more by itself before the failure shows, as
			// one caught mid-write reads whole a moment later.
			if (!this.#readAgain) return READ_FAILED;
			this.#readAgain = false;
			this.#endConversation();
			return this.#take();
		}
		if (reading.kind === 'opening') return OPENING;
		this.#readAgain = true;
		const previous = id === null ? (last.get(this.#presentationId) ?? null) : null;
		const shown = this.#shown;
		return shown.kind === 'shown' &&
			shown.conversation === conversation.live &&
			shown.feed === reading.feed &&
			shown.previous === previous
			? shown
			: {
					arrived: conversation.arrived,
					conversation: conversation.live,
					draft: conversation.draft,
					feed: reading.feed,
					keep: conversation.keep,
					kind: 'shown',
					module,
					previous,
					subagents: this.#subagents,
				};
	}

	/**
	 * Ends the conversation read now where the Agent is in the conversation `id` instead, and whether
	 * the person went there from it. What they typed and have not sent goes along with them, and
	 * stays with its conversation where the Agent went from its terminal.
	 */
	#leaveFor(id: string | null): boolean {
		const current = this.#conversation;
		if (current === null || current.id === id) return false;
		const arrived = current.live.leaving();
		// The conversation shown before the first message goes on in the record that message starts.
		const started = !arrived && current.id === null && this.#acts();
		if (arrived || started) current.draft.moveTo(conversationKey(this.#presentationId, id));
		if (started) {
			current.keep.moveTo(conversationKey(this.#presentationId, id));
			current.id = id;
		} else this.#endConversation();
		return arrived;
	}

	#endConversation(): void {
		const conversation = this.#conversation;
		this.#conversation = null;
		if (conversation === null) return;
		conversation.stop();
		conversation.live.dispose();
	}

	#show(shown: WorkbenchConversationShown): void {
		if (shown === this.#shown) return;
		this.#shown = shown;
		for (const listener of this.#listeners) listener();
	}
}

/**
 * The window's conversations of the Agents in its terminals, each read only while a Panel shows it.
 * The record's bytes come from the Agent's machine each time; what is read stays in memory only while
 * a Panel holds it. What the person typed in a conversation's input box and has not sent stays in the
 * window's memory until they send it, as long as the window lasts, and so does which conversation each
 * terminal's Agent was in last; where the person reads each of the conversations shown last, and
 * what they opened there, stays too, so that a conversation shows again as they left it.
 */
export class WorkbenchConversationSessions {
	readonly #chunk = new ConversationChunk();
	readonly #memory: ConversationMemory = {
		drafts: new Map(),
		handed: new Map(),
		last: new Map(),
		returned: new Map(),
		views: new Map(),
	};
	readonly #ports: ConversationPorts;
	readonly #sessions = new Map<string, WorkbenchConversationSession>();

	/**
	 * `act` carries out what the person does in a conversation on its Agent's screen, with the
	 * intents beyond its usual ones that `takes` names, and `interfaces` reads what that screen asks
	 * of them, where the Session serves each.
	 */
	constructor(
		conversations: WorkbenchAgentConversations,
		act: AgentInterfaceAct | undefined,
		interfaces: WorkbenchAgentInterfaces | undefined,
		takes: LiveIntentsTaken = TAKES_NOTHING_MORE,
	) {
		this.#ports = { act, conversations, interfaces, takes };
	}

	/**
	 * Holds the conversation of the Agent in a Panel's main terminal: `provider` is the Agent that
	 * runs there, `workspace` the folder its files are named from, and `activity` what it does now.
	 */
	hold(
		presentationId: TerminalPresentationId,
		start: {
			readonly activity: LiveConversationActivity;
			readonly provider: WorkbenchConversationProvider;
			readonly workspace: string | null;
		},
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
		let released = false;
		return {
			getSnapshot: held.getSnapshot,
			release: () => {
				if (released) return;
				released = true;
				if (!held.release()) return;
				// A view that takes over from this one in the same moment, as a conversation does from
				// the page its Agent started on, goes on with it as it stands.
				queueMicrotask(() => {
					if (!held.unheld()) return;
					held.close();
					if (this.#sessions.get(presentationId) === held) this.#sessions.delete(presentationId);
				});
			},
			noteHandledInTerminal: () => held.noteHandledInTerminal(),
			retry: () => held.retry(),
			setActivity: (next) => held.setActivity(next),
			setProvider: (next) => held.setProvider(next),
			subscribe: held.subscribe,
		};
	}

	/**
	 * What the conversation in a terminal that a view holds shows now, for a view that takes it over to
	 * show from its first frame; null where none holds it.
	 */
	peek(presentationId: TerminalPresentationId): WorkbenchConversationShown | null {
		return this.#sessions.get(presentationId)?.getSnapshot() ?? null;
	}

	/**
	 * Gives the conversation that next shows in a terminal a message that came back before it showed,
	 * as the first message of its Agent's start that the Agent did not take.
	 */
	returnMessage(presentationId: TerminalPresentationId, message: LiveReturnedMessage): void {
		this.#memory.returned.set(presentationId, message);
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

	dispose(): void {
		for (const session of this.#sessions.values()) session.close();
		this.#sessions.clear();
		this.#memory.drafts.clear();
		this.#memory.handed.clear();
		this.#memory.last.clear();
		this.#memory.returned.clear();
		this.#memory.views.clear();
	}
}
