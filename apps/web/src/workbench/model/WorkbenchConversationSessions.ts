import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import {
	loadAgentConversationLive,
	type AgentConversationLiveModule,
	type LiveConversation,
	type LiveConversationActivity,
	type LiveConversationDraft,
	type LiveConversationFeed,
	type LiveInterfaceAct,
	type LiveRecordFollow,
	type LiveRecordState,
	type LiveSubagentRecords,
} from '../../agent-conversation-live';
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
			readonly conversation: LiveConversation;
			/** What the person typed in the conversation's input box and has not sent. */
			readonly draft: LiveConversationDraft;
			readonly feed: LiveConversationFeed;
			readonly module: AgentConversationLiveModule;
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
 * What the person typed in each conversation's input box and has not sent, by terminal and
 * conversation, kept in the window's memory only, so that it is there again when the conversation
 * shows again; nothing stores it, and it goes with the window.
 */
class ConversationDrafts {
	readonly #drafts = new Map<string, string>();

	/** The draft of the conversation `key` names at each read and write. */
	of(key: () => string): LiveConversationDraft {
		return {
			read: () => this.#drafts.get(key()) ?? '',
			write: (text) => {
				if (text === '') this.#drafts.delete(key());
				else this.#drafts.set(key(), text);
			},
		};
	}

	/** Moves a draft to another key, which keeps its own where it has one. */
	move(from: string, to: string): void {
		const text = this.#drafts.get(from);
		this.#drafts.delete(from);
		if (text !== undefined && !this.#drafts.has(to)) this.#drafts.set(to, text);
	}

	clear(): void {
		this.#drafts.clear();
	}
}

/** The key of the draft of the conversation `id` in a terminal, or of its conversation before one. */
function draftKey(presentationId: TerminalPresentationId, id: string | null): string {
	return id === null ? `${presentationId}\n` : `${presentationId}\n${id}`;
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
				return followed.record === null
					? NO_RECORD
					: { file: followed.record.file, kind: 'file', size: followed.record.size };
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
	readonly draft: LiveConversationDraft;
	readonly live: LiveConversation;
	readonly stop: () => void;
}

/** The Ports a Panel's conversation takes from the window, each absent where its Session lacks it. */
interface ConversationPorts {
	readonly act: AgentInterfaceAct | undefined;
	readonly conversations: WorkbenchAgentConversations;
	readonly interfaces: WorkbenchAgentInterfaces | undefined;
}

/**
 * The conversation of the Agent in one terminal, shared by the Panels that show it at once, as the
 * old and new layout of a Tab do while the new one takes over: the Session's follow of the record,
 * the conversation read from it, and, where the Session acts on Antigravity CLI's screen, its
 * reading of that screen, all of which end with the last hold. Such an Agent's conversation shows
 * before its first message, which the person can send from it.
 */
class WorkbenchConversationSession {
	/** Acts on the screen of the Agent in this terminal; null where nothing can. */
	readonly #act: LiveInterfaceAct | null;
	#activity: LiveConversationActivity;
	readonly #chunk: ConversationChunk;
	#closed = false;
	#conversation: OpenConversation | null = null;
	readonly #drafts: ConversationDrafts;
	readonly #follow: WorkbenchAgentConversationFollow;
	#holds = 0;
	readonly #interfaces: WorkbenchAgentInterfaces | undefined;
	readonly #listeners = new Set<() => void>();
	readonly #presentationId: TerminalPresentationId;
	#provider: WorkbenchConversationProvider;
	#readAgain = true;
	#refreshing = false;
	#shown: WorkbenchConversationShown = LOCATING;
	readonly #stopChunk: () => void;
	readonly #subagents: LiveSubagentRecords;
	readonly #stopFollow: () => void;
	#watch: { readonly watch: WorkbenchAgentInterfaceWatch; readonly stop: () => void } | null = null;
	readonly #workspace: string | null;

	constructor(
		ports: ConversationPorts,
		chunk: ConversationChunk,
		drafts: ConversationDrafts,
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
		this.#drafts = drafts;
		this.#interfaces = ports.interfaces;
		this.#presentationId = presentationId;
		this.#provider = start.provider;
		this.#workspace = start.workspace;
		this.#follow = ports.conversations.follow(presentationId, null);
		// Only Antigravity CLI keeps a subagent's record apart, which the Session names.
		this.#subagents = {
			follow: (link) => subagentRecord(ports.conversations.follow(presentationId, link.id)),
			names: () => {
				const followed = this.#follow.getSnapshot();
				return followed.kind === 'located' && followed.provider === 'antigravity';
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

	/** Ends one hold; true once none is left and the session closed. */
	release(): boolean {
		this.#holds -= 1;
		if (this.#holds > 0) return false;
		this.close();
		return true;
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
		const current = this.#conversation;
		// The conversation shown before the first message goes on in the record that message starts.
		if (current?.id === null && id !== null && this.#acts()) {
			this.#drafts.move(draftKey(this.#presentationId, null), draftKey(this.#presentationId, id));
			current.id = id;
		}
		if (current !== null && current.id !== id) this.#endConversation();
		const module = this.#chunk.module();
		if (module === null) return this.#chunk.failed ? LOAD_FAILED : OPENING;
		let conversation = this.#conversation;
		if (conversation === null) {
			const live = module.openLiveConversation({
				act: this.#act,
				activity: this.#activity,
				context: { id, workspace: this.#workspace },
				source: followed.kind === 'located' ? followed.provider : 'antigravity',
			});
			const presentationId = this.#presentationId;
			const opened: OpenConversation = {
				draft: this.#drafts.of(() => draftKey(presentationId, opened.id)),
				id,
				live,
				stop: live.subscribe(() => this.#refresh()),
			};
			conversation = opened;
			this.#conversation = conversation;
			const watched = this.#watch;
			if (watched !== null) live.setInterface(watched.watch.getSnapshot());
		}
		// While the Session finds the file again, the conversation read so far stays.
		if (followed.kind === 'located' && followed.record !== null) {
			conversation.live.update(followed.record.file, followed.record.size);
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
		const shown = this.#shown;
		return shown.kind === 'shown' &&
			shown.conversation === conversation.live &&
			shown.feed === reading.feed
			? shown
			: {
					conversation: conversation.live,
					draft: conversation.draft,
					feed: reading.feed,
					kind: 'shown',
					module,
					subagents: this.#subagents,
				};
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
 * window's memory until they send it, as long as the window lasts.
 */
export class WorkbenchConversationSessions {
	readonly #chunk = new ConversationChunk();
	readonly #drafts = new ConversationDrafts();
	readonly #ports: ConversationPorts;
	readonly #sessions = new Map<string, WorkbenchConversationSession>();

	/**
	 * `act` carries out what the person does in a conversation on its Agent's screen, and
	 * `interfaces` reads what that screen asks of them, where the Session serves each.
	 */
	constructor(
		conversations: WorkbenchAgentConversations,
		act: AgentInterfaceAct | undefined,
		interfaces: WorkbenchAgentInterfaces | undefined,
	) {
		this.#ports = { act, conversations, interfaces };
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
				this.#drafts,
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
				if (held.release() && this.#sessions.get(presentationId) === held) {
					this.#sessions.delete(presentationId);
				}
			},
			noteHandledInTerminal: () => held.noteHandledInTerminal(),
			retry: () => held.retry(),
			setActivity: (next) => held.setActivity(next),
			setProvider: (next) => held.setProvider(next),
			subscribe: held.subscribe,
		};
	}

	dispose(): void {
		for (const session of this.#sessions.values()) session.close();
		this.#sessions.clear();
		this.#drafts.clear();
	}
}
