import type {
	AgentConversation,
	ConversationContent,
	ConversationContentReference,
} from '../agent-conversation-model';
import { agentAway } from '../agent-conversation-policy';
import type { ConversationSnapshot } from '../agent-conversation-view';
import { LiveTranscript, type KeptText, type TranscriptClientShare } from '../agent-transcripts';
import type {
	LiveFirstCommand,
	LiveConversation,
	LiveConversationActivity,
	LiveConversationOptions,
	LiveConversationReading,
	LiveKeptConversation,
	LiveOpenedSubagent,
	LiveRecord,
	LiveRecordReader,
} from './agent-conversation-live-contract';
import type { LiveInterfaceReading } from './live-interface-contract';
import { KeptConversation } from './KeptConversation';
import { LiveRecordFeed } from './LiveRecordFeed';
import { ReturningFeed } from './ReturningFeed';
import { SubagentCall } from './SubagentCall';
import { SubagentStates } from './SubagentStates';

const OPENING: LiveConversationReading = { kind: 'opening' };
const FAILED: LiveConversationReading = { kind: 'failed' };
const UNREADABLE: ConversationContent = { kind: 'unreadable' };

/** An Agent's conversation before its first message, with nothing in it. */
function emptyConversation({
	context,
	source,
}: Pick<LiveConversationOptions, 'context' | 'source'>): AgentConversation {
	return {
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
	};
}

/**
 * One conversation read from its Agent's record: a large record's end first, then all of it, then
 * each change, which the feed gives the view. One without an ID yet, an Agent's before its first
 * message, shows at once with nothing in it, and one the window kept since it showed last shows at
 * once as it was; the record of either reads into the same feed.
 */
export class RecordConversation implements LiveConversation {
	#activity: LiveConversationActivity;
	/** When the Agent's present run started, which the feed takes once there is one. */
	#agentStartedAt: number | null = null;
	readonly #client: TranscriptClientShare;
	/** The command a subagent's request on the Agent's screen leaves out; null where nothing acts on it. */
	readonly #call: SubagentCall | null;
	#disposed = false;
	/** The view's feed, once the record's first part is read or the conversation starts empty. */
	#feed: LiveRecordFeed | null = null;
	/** What the Session reads of the Agent's screen, which the feed takes once there is one. */
	#interface: LiveInterfaceReading = { kind: 'pending' };
	readonly #listeners = new Set<() => void>();
	readonly #live: LiveTranscript;
	#opened: LiveOpenedSubagent | null;
	readonly reader: LiveRecordReader;
	#reading: LiveConversationReading = OPENING;
	/** Whether the record was read since the conversation opened, or there is none to read. */
	#recordRead: boolean;
	/** The feed of a conversation the window kept, which stands before the other; null for any other. */
	#returning: ReturningFeed | null = null;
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
		kept: given,
		models,
		noteCommands,
		noteEnding,
		noteModels,
		noteRewind,
		noteTurnEnd,
		reader: recordReader,
		rewinds,
		showTerminal,
		source,
		subagents,
		takes,
		turnEnds,
	}: LiveConversationOptions) {
		const kept = given instanceof KeptConversation ? given : null;
		this.#activity = activity;
		this.#client = recordReader.share();
		this.#opened = kept?.opened ?? null;
		this.#recordRead = context.id === null;
		this.reader = recordReader;
		// Antigravity CLI is the one Agent whose screen the Session acts on, but for a Ctrl+C.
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
			showTerminal,
			takes,
			turnEnds,
			typeControlC: takes.controlC ? act : null,
		};
		const reader =
			subagents === null
				? null
				: { client: this.#client, records: subagents, source, workspace: context.workspace };
		this.#subagents =
			reader === null
				? null
				: new SubagentStates(
						reader,
						(states) => {
							this.#feed?.setSubagentStates(states);
							this.#watchCall();
						},
						kept?.notes.subagents,
					);
		this.#call =
			reader === null || acts === null
				? null
				: new SubagentCall(reader, (call) => {
						this.#feed?.setSubagentCall(call);
						this.#goOn();
					});
		this.#live = new LiveTranscript(
			this.#client,
			source,
			{ title: null, workspace: context.workspace },
			{
				conversation: (conversation, unread) => {
					if (this.#disposed || this.#reading.kind === 'failed') return;
					if (this.#feed === null) {
						this.#open(new LiveRecordFeed(conversation, unread, this.#activity, ways));
					} else this.#feed.show(conversation, unread);
					this.#recordRead = true;
					this.#watchSubagents();
					this.#watchCall();
				},
				failed: () => {
					if (!this.#disposed) this.#set(FAILED);
				},
			},
			kept?.record,
		);
		if (kept === null && context.id !== null) return;
		const read = kept?.record ?? {
			conversation: emptyConversation({ context, source }),
			unread: 0,
		};
		const feed = new LiveRecordFeed(read.conversation, read.unread, activity, ways, kept?.notes);
		if (kept !== null) this.#returning = new ReturningFeed(feed, kept, activity, inAgentBox);
		this.#open(feed);
		this.#watchSubagents();
	}

	get opened(): LiveOpenedSubagent | null {
		return this.#opened;
	}

	setOpened(opened: LiveOpenedSubagent | null): void {
		this.#opened = opened;
	}

	readonly getSnapshot = (): LiveConversationReading => this.#reading;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	update(id: string, { agentStartedAt, endsAt, file, size }: LiveRecord): void {
		if (this.#disposed || this.#reading.kind === 'failed') return;
		if (agentStartedAt !== this.#agentStartedAt) {
			this.#agentStartedAt = agentStartedAt;
			const feed = this.#feed;
			if (feed !== null) {
				feed.setAgentStart(agentStartedAt);
				this.#watchSubagents();
			}
		}
		this.#live.update(id, file, size, endsAt);
	}

	setActivity(activity: LiveConversationActivity): void {
		this.#activity = activity;
		this.#feed?.setActivity(activity);
		this.#returning?.setActivity(activity);
		this.#watchSubagents();
		this.#goOn();
	}

	leaving(): boolean {
		return this.#feed?.leaving() ?? false;
	}

	sending(): Promise<unknown> | null {
		return this.#returning?.sending() ?? this.#feed?.sending() ?? null;
	}

	agentDraft(): ConversationSnapshot['agentDraft'] {
		return this.#feed?.current().agentDraft;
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

	kept(text: KeptText, place: string | null): LiveKeptConversation | null {
		const feed = this.#feed;
		if (feed === null || this.#reading.kind !== 'shown') return null;
		// Left before it was read again, it is what it was.
		const { activity, notes, record, snapshot } = this.#returning?.before ?? {
			activity: this.#activity,
			notes: feed.notes(),
			record: this.#live.read(),
			snapshot: feed.current(),
		};
		const shown = { activity, notes, opened: this.#openedAsKept(text), record, snapshot };
		return new KeptConversation(shown, text, place);
	}

	/** The subagent's conversation that shows in this one's place, or did, with no more than `text` of it. */
	#openedAsKept(text: KeptText): LiveOpenedSubagent | null {
		const opened = this.#opened;
		if (opened === null) return null;
		const kept = opened.live?.kept(text, opened.keep.reads()) ?? opened.kept;
		return { ...opened, kept, live: null };
	}

	dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		this.#returning?.dispose();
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
		this.#goOn();
	}

	/** Has a conversation the window kept go on as it is, once all of what it shows is read again. */
	#goOn(): void {
		const returning = this.#returning;
		if (returning === null) return;
		const screenRead = this.#screenRead();
		// The Session may name no record any more of an Agent that is away, which writes nothing either.
		const recordRead = this.#recordRead || agentAway(this.#activity);
		if (screenRead && recordRead) returning.read('all');
		else if (screenRead || recordRead) returning.read('some');
	}

	/** Whether what the Agent's screen shows is read, with what a request on it leaves out. */
	#screenRead(): boolean {
		const { kind } = this.#interface;
		if (this.#feed?.terminal === null) return true;
		if (kind === 'pending' || this.#call?.reading === true) return false;
		// One that nothing here can read shows as such only once it lasts.
		return kind !== 'unknown' || (this.#feed?.current().agentScreenUnread ?? null) !== null;
	}

	#open(feed: LiveRecordFeed): void {
		this.#feed = feed;
		feed.setAgentStart(this.#agentStartedAt);
		feed.setInterface(this.#interface);
		this.#set({ feed: this.#returning ?? feed, kind: 'shown' });
	}

	#set(reading: LiveConversationReading): void {
		this.#reading = reading;
		for (const listener of this.#listeners) listener();
	}
}
