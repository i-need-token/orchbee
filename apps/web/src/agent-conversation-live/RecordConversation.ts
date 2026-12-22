import type {
	ConversationContent,
	ConversationContentReference,
} from '../agent-conversation-model';
import { LiveTranscript, TranscriptWorkerClient } from '../agent-transcripts';
import type {
	LiveAnsweredCommand,
	LiveConversation,
	LiveConversationActivity,
	LiveConversationOptions,
	LiveConversationReading,
	LiveRecord,
} from './agent-conversation-live-contract';
import type { LiveInterfaceReading } from './live-interface-contract';
import { LiveRecordFeed } from './LiveRecordFeed';
import { SubagentCommand } from './SubagentCommand';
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
	readonly #command: SubagentCommand | null;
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
		context,
		endings,
		handBack,
		inAgentBox,
		noteEnding,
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
			endings,
			handBack,
			inAgentBox,
			noteEnding,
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
						this.#watchCommand();
					});
		this.#command =
			reader === null || acts === null
				? null
				: new SubagentCommand(reader, (command) => this.#feed?.setUnshownCommand(command));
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
					this.#watchCommand();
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
						entries: [],
						id: source,
						lastStep: null,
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

	update({ agentStartedAt, file, size }: LiveRecord): void {
		if (this.#disposed || this.#reading.kind === 'failed') return;
		if (agentStartedAt !== this.#agentStartedAt) {
			this.#agentStartedAt = agentStartedAt;
			const feed = this.#feed;
			if (feed !== null) {
				feed.setAgentStart(agentStartedAt);
				this.#watchSubagents();
			}
		}
		this.#live.update(file, size);
	}

	setActivity(activity: LiveConversationActivity): void {
		this.#activity = activity;
		this.#feed?.setActivity(activity);
		this.#watchSubagents();
	}

	leaving(): boolean {
		return this.#feed?.leaving() ?? false;
	}

	setInterface(reading: LiveInterfaceReading): void {
		this.#interface = reading;
		this.#feed?.setInterface(reading);
		this.#watchSubagents();
		this.#watchCommand();
	}

	showAnswered(command: LiveAnsweredCommand): void {
		this.#feed?.showAnswered(command);
	}

	readonly readContent = (reference: ConversationContentReference): Promise<ConversationContent> =>
		this.#disposed ? Promise.resolve(UNREADABLE) : this.#live.readContent(reference.token);

	dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		this.#command?.dispose();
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

	/** Looks for the command the Agent's screen leaves out among the subagents as they stand now. */
	#watchCommand(): void {
		const feed = this.#feed;
		if (feed !== null) this.#command?.watch(this.#interface, feed.current().conversation);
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
