import type {
	ConversationContent,
	ConversationContentReference,
} from '../agent-conversation-model';
import { LiveTranscript, TranscriptWorkerClient } from '../agent-transcripts';
import type {
	LiveFirstCommand,
	LiveConversation,
	LiveConversationActivity,
	LiveConversationOptions,
	LiveConversationReading,
	LiveRecord,
} from './agent-conversation-live-contract';
import type { LiveInterfaceReading } from './live-interface-contract';
import { LiveRecordFeed } from './LiveRecordFeed';
import { SubagentCall } from './SubagentCall';
import { SubagentStates } from './SubagentStates';

const OPENING: LiveConversationReading = { kind: 'opening' };
const FAILED: LiveConversationReading = { kind: 'failed' };
const UNREADABLE: ConversationContent = { kind: 'unreadable' };

/**
 * One conversation read from its Agent's record on a reader thread of its own: a large record's end
 * first, then all of it, then each change, which the feed gives the view. One without an ID yet, an
 * Agent's before its first message, shows at once with nothing in it, and its record, once the Agent
 * writes one, reads into the same feed.
 */
export class RecordConversation implements LiveConversation {
	#activity: LiveConversationActivity;
	/** When the Agent's present run started, which the feed takes once there is one. */
	#agentStartedAt: number | null = null;
	readonly #client = new TranscriptWorkerClient();
	/** The command a subagent's request on the Agent's screen leaves out; null where nothing acts on it. */
	readonly #call: SubagentCall | null;
	#disposed = false;
	/** The view's feed, once the record's first part is read or the conversation starts empty. */
	#feed: LiveRecordFeed | null = null;
	/** What the Session reads of the Agent's screen, which the feed takes once there is one. */
	#interface: LiveInterfaceReading = { kind: 'pending' };
	readonly #listeners = new Set<() => void>();
	readonly #live: LiveTranscript;
	#reading: LiveConversationReading = OPENING;
	/** How the subagents stand whose states this record leaves open; null where nothing shows them. */
	readonly #subagents: SubagentStates | null;

	constructor({
		act,
		activity,
		commands,
		context,
		endings,
		handBack,
		inAgentBox,
		models,
		noteCommands,
		noteEnding,
		noteModels,
		noteRewind,
		noteTurnEnd,
		rewinds,
		source,
		subagents,
		takes,
		turnEnds,
	}: LiveConversationOptions) {
		this.#activity = activity;
		// Antigravity CLI is the one Agent whose screen the Session acts on.
		const acts = source === 'antigravity' ? act : null;
		const ways = {
			act: acts,
			commands,
			endings,
			handBack,
			inAgentBox,
			models,
			noteCommands,
			noteEnding,
			noteModels,
			noteRewind,
			noteTurnEnd,
			rewinds,
			takes,
			turnEnds,
		};
		const reader =
			subagents === null
				? null
				: { client: this.#client, records: subagents, source, workspace: context.workspace };
		this.#subagents =
			reader === null
				? null
				: new SubagentStates(reader, (states) => {
						this.#feed?.setSubagentStates(states);
						this.#watchCall();
					});
		this.#call =
			reader === null || acts === null
				? null
				: new SubagentCall(reader, (call) => this.#feed?.setSubagentCall(call));
		this.#live = new LiveTranscript(
			this.#client,
			source,
			{ id: context.id, title: null, workspace: context.workspace },
			{
				conversation: (conversation, unread) => {
					if (this.#disposed || this.#reading.kind === 'failed') return;
					if (this.#feed === null) {
						this.#open(new LiveRecordFeed(conversation, unread, this.#activity, ways));
					} else this.#feed.show(conversation, unread);
					this.#watchSubagents();
					this.#watchCall();
				},
				failed: () => {
					if (!this.#disposed) this.#set(FAILED);
				},
			},
		);
		if (context.id === null) {
			this.#open(
				new LiveRecordFeed(
					{
						background: [],
						context: null,
						entries: [],
						id: source,
						lastStep: null,
						nextMessage: null,
						parent: null,
						pullRequest: null,
						source,
						title: null,
						truncatedStart: false,
						workspace: context.workspace,
					},
					0,
					activity,
					ways,
				),
			);
		}
	}

	readonly getSnapshot = (): LiveConversationReading => this.#reading;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	update({ agentStartedAt, endsAt, file, size }: LiveRecord): void {
		if (this.#disposed || this.#reading.kind === 'failed') return;
		if (agentStartedAt !== this.#agentStartedAt) {
			this.#agentStartedAt = agentStartedAt;
			const feed = this.#feed;
			if (feed !== null) {
				feed.setAgentStart(agentStartedAt);
				this.#watchSubagents();
			}
		}
		this.#live.update(file, size, endsAt);
	}

	setActivity(activity: LiveConversationActivity): void {
		this.#activity = activity;
		this.#feed?.setActivity(activity);
		this.#watchSubagents();
	}

	leaving(): boolean {
		return this.#feed?.leaving() ?? false;
	}

	sending(): Promise<unknown> | null {
		return this.#feed?.sending() ?? null;
	}

	setInterface(reading: LiveInterfaceReading): void {
		this.#interface = reading;
		this.#feed?.setInterface(reading);
		this.#watchSubagents();
		this.#watchCall();
	}

	showFirstCommand(command: LiveFirstCommand): void {
		this.#feed?.showFirstCommand(command);
	}

	readonly readContent = (reference: ConversationContentReference): Promise<ConversationContent> =>
		this.#disposed ? Promise.resolve(UNREADABLE) : this.#live.readContent(reference.token);

	dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		this.#call?.dispose();
		this.#subagents?.dispose();
		this.#live.dispose();
		this.#client.dispose();
		this.#feed?.dispose();
		this.#listeners.clear();
	}

	/** Reads the records of the subagents whose states the conversation's leaves open now. */
	#watchSubagents(): void {
		const feed = this.#feed;
		if (feed !== null) this.#subagents?.watch(feed.background(), this.#agentStartedAt);
	}

	/** Looks for what the Agent's screen leaves out of a request among the subagents as they stand now. */
	#watchCall(): void {
		const feed = this.#feed;
		if (feed !== null) this.#call?.watch(this.#interface, feed.current().conversation);
	}

	#open(feed: LiveRecordFeed): void {
		this.#feed = feed;
		feed.setAgentStart(this.#agentStartedAt);
		feed.setInterface(this.#interface);
		this.#set({ feed, kind: 'shown' });
	}

	#set(reading: LiveConversationReading): void {
		this.#reading = reading;
		for (const listener of this.#listeners) listener();
	}
}
