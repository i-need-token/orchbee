import type {
	ConversationContent,
	ConversationContentReference,
} from '../agent-conversation-model';
import { LiveTranscript, TranscriptWorkerClient, type LiveRecordFile } from '../agent-transcripts';
import type {
	LiveConversation,
	LiveConversationActivity,
	LiveConversationOptions,
	LiveConversationReading,
} from './agent-conversation-live-contract';
import { LiveRecordFeed } from './LiveRecordFeed';

const OPENING: LiveConversationReading = { kind: 'opening' };
const FAILED: LiveConversationReading = { kind: 'failed' };
const UNREADABLE: ConversationContent = { kind: 'unreadable' };

/**
 * One conversation read from its Agent's record on a reader thread of its own: a large record's end
 * first, then all of it, then each change, which the feed gives the view.
 */
export class RecordConversation implements LiveConversation {
	#activity: LiveConversationActivity;
	readonly #client = new TranscriptWorkerClient();
	#disposed = false;
	/** The view's feed, once the record's first part is read. */
	#feed: LiveRecordFeed | null = null;
	readonly #listeners = new Set<() => void>();
	readonly #live: LiveTranscript;
	#reading: LiveConversationReading = OPENING;

	constructor({ act, activity, context, source }: LiveConversationOptions) {
		this.#activity = activity;
		// Antigravity CLI is the one Agent whose screen the Session acts on.
		const acts = source === 'antigravity' ? act : null;
		this.#live = new LiveTranscript(
			this.#client,
			source,
			{ id: context.id, title: null, workspace: context.workspace },
			{
				conversation: (conversation, unread) => {
					if (this.#disposed || this.#reading.kind === 'failed') return;
					if (this.#feed !== null) {
						this.#feed.show(conversation, unread);
						return;
					}
					this.#feed = new LiveRecordFeed(conversation, unread, this.#activity, acts);
					this.#set({ feed: this.#feed, kind: 'shown' });
				},
				failed: () => {
					if (!this.#disposed) this.#set(FAILED);
				},
			},
		);
	}

	readonly getSnapshot = (): LiveConversationReading => this.#reading;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	update(file: LiveRecordFile, size: number): void {
		if (this.#disposed || this.#reading.kind === 'failed') return;
		this.#live.update(file, size);
	}

	setActivity(activity: LiveConversationActivity): void {
		this.#activity = activity;
		this.#feed?.setActivity(activity);
	}

	noteHandledInTerminal(): void {
		this.#feed?.noteHandledInTerminal();
	}

	readonly readContent = (reference: ConversationContentReference): Promise<ConversationContent> =>
		this.#disposed ? Promise.resolve(UNREADABLE) : this.#live.readContent(reference.token);

	dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		this.#live.dispose();
		this.#client.dispose();
		this.#feed?.dispose();
		this.#listeners.clear();
	}

	#set(reading: LiveConversationReading): void {
		this.#reading = reading;
		for (const listener of this.#listeners) listener();
	}
}
