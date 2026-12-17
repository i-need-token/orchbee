import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import {
	loadAgentConversationLive,
	type AgentConversationLiveModule,
	type LiveConversation,
	type LiveConversationActivity,
	type LiveConversationFeed,
	type LiveInterfaceAct,
} from '../../agent-conversation-live';
import type {
	WorkbenchAgentConversationFollow,
	WorkbenchAgentConversations,
	WorkbenchConversationAbsence,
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
			readonly feed: LiveConversationFeed;
			readonly module: AgentConversationLiveModule;
	  };

/** One Panel's hold of its conversation, which ends with `release`. */
export interface WorkbenchConversationHold {
	readonly getSnapshot: () => WorkbenchConversationShown;
	readonly subscribe: (listener: () => void) => () => void;
	setActivity(activity: LiveConversationActivity): void;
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
 * The conversation of the Agent in one terminal, shared by the Panels that show it at once, as the
 * old and new layout of a Tab do while the new one takes over: the Session's follow of the record,
 * and the conversation read from it, which ends with the last hold.
 */
class WorkbenchConversationSession {
	/** Acts on the screen of the Agent in this terminal; null where nothing can. */
	readonly #act: LiveInterfaceAct | null;
	#activity: LiveConversationActivity;
	readonly #chunk: ConversationChunk;
	#closed = false;
	#conversation: {
		readonly id: string;
		readonly live: LiveConversation;
		readonly stop: () => void;
	} | null = null;
	readonly #follow: WorkbenchAgentConversationFollow;
	#holds = 0;
	readonly #listeners = new Set<() => void>();
	#readAgain = true;
	#refreshing = false;
	#shown: WorkbenchConversationShown = LOCATING;
	readonly #stopChunk: () => void;
	readonly #stopFollow: () => void;
	readonly #workspace: string | null;

	constructor(
		port: WorkbenchAgentConversations,
		act: AgentInterfaceAct | undefined,
		chunk: ConversationChunk,
		presentationId: TerminalPresentationId,
		workspace: string | null,
		activity: LiveConversationActivity,
	) {
		this.#act = act === undefined ? null : (intent) => act(presentationId, intent);
		this.#activity = activity;
		this.#chunk = chunk;
		this.#workspace = workspace;
		this.#follow = port.follow(presentationId);
		this.#stopFollow = this.#follow.subscribe(() => this.#refresh());
		this.#stopChunk = chunk.subscribe(() => this.#refresh());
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
		this.#endConversation();
		this.#listeners.clear();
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
		if (followed.kind !== 'located') {
			this.#endConversation();
			if (followed.kind === 'absent') return followed;
			return followed.kind === 'locating' ? LOCATING : UNAVAILABLE;
		}
		if (followed.unreadable) {
			this.#endConversation();
			return UNREADABLE;
		}
		if (this.#conversation !== null && this.#conversation.id !== followed.conversationId) {
			this.#endConversation();
		}
		const module = this.#chunk.module();
		if (module === null) return this.#chunk.failed ? LOAD_FAILED : OPENING;
		let conversation = this.#conversation;
		if (conversation === null) {
			const live = module.openLiveConversation({
				act: this.#act,
				activity: this.#activity,
				context: { id: followed.conversationId, workspace: this.#workspace },
				source: followed.provider,
			});
			conversation = {
				id: followed.conversationId,
				live,
				stop: live.subscribe(() => this.#refresh()),
			};
			this.#conversation = conversation;
		}
		// While the Session finds the file again, the conversation read so far stays.
		if (followed.record !== null) {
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
			: { conversation: conversation.live, feed: reading.feed, kind: 'shown', module };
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
 * a Panel holds it.
 */
export class WorkbenchConversationSessions {
	readonly #act: AgentInterfaceAct | undefined;
	readonly #chunk = new ConversationChunk();
	readonly #port: WorkbenchAgentConversations;
	readonly #sessions = new Map<string, WorkbenchConversationSession>();

	/** `act` carries out what the person does in a conversation on its Agent's screen, where it can. */
	constructor(port: WorkbenchAgentConversations, act: AgentInterfaceAct | undefined) {
		this.#act = act;
		this.#port = port;
	}

	/**
	 * Holds the conversation of the Agent in a Panel's main terminal; `workspace` is the folder its
	 * files are named from, and `activity` what the Agent does now.
	 */
	hold(
		presentationId: TerminalPresentationId,
		workspace: string | null,
		activity: LiveConversationActivity,
	): WorkbenchConversationHold {
		let session = this.#sessions.get(presentationId);
		if (session === undefined) {
			session = new WorkbenchConversationSession(
				this.#port,
				this.#act,
				this.#chunk,
				presentationId,
				workspace,
				activity,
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
			subscribe: held.subscribe,
		};
	}

	dispose(): void {
		for (const session of this.#sessions.values()) session.close();
		this.#sessions.clear();
	}
}
