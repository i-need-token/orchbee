import type { ConversationSnapshot } from '../agent-conversation-view';
import {
	endOfReading,
	readLength,
	startingWith,
	type KeptText,
	type ReadConversation,
} from '../agent-transcripts';
import type {
	LiveConversationActivity,
	LiveKeptConversation,
	LiveOpenedSubagent,
} from './agent-conversation-live-contract';
import type { FeedNotes } from './feed-notes';
import { placeholderHeight } from './placeholderHeight';

/** A conversation as it shows last: what the Session sees its Agent do, and what the feed has of it. */
interface ShownLast {
	readonly activity: LiveConversationActivity;
	readonly notes: FeedNotes;
	/** The subagent's conversation that showed in its place; null for none. */
	readonly opened: LiveOpenedSubagent | null;
	/** What was read of its record; null for a conversation before its Agent's first message. */
	readonly record: ReadConversation | null;
	readonly snapshot: ConversationSnapshot;
}

/**
 * What it goes on showing until its Agent's screen is read again: not what came back out of the Agent's
 * input box, which goes to the draft as the conversation closes, nor a screen that nothing could read,
 * which only counts while it stands there.
 */
function goingOn(snapshot: ConversationSnapshot): ConversationSnapshot {
	const { agentScreenUnread: unread, handedBack } = snapshot;
	return {
		...snapshot,
		agentScreenUnread: unread === undefined ? undefined : null,
		handedBack: handedBack === undefined ? undefined : [],
	};
}

/**
 * A conversation that shows no more, for the next time it does: as it showed last, to show at once,
 * and what was read of its record, to read on from there. Of a long one only the end is kept, the
 * same of both, as `text` says and from where the person reads, the entry `place`, where that may be,
 * and as much again of a subagent's that showed in its place.
 */
export class KeptConversation implements LiveKeptConversation, ShownLast {
	readonly activity: LiveConversationActivity;
	readonly length: number;
	readonly notes: FeedNotes;
	readonly opened: LiveOpenedSubagent | null;
	readonly #place: string | null;
	readonly record: ReadConversation | null;
	readonly snapshot: ConversationSnapshot;

	constructor(
		{ activity, notes, opened, record, snapshot }: ShownLast,
		text: KeptText,
		place: string | null,
	) {
		const read = record === null ? null : endOfReading(record, text, place);
		const inPlace = opened?.kept instanceof KeptConversation ? opened.kept.within(text) : null;
		const statusLine = JSON.stringify(notes.statusLine);
		this.activity = activity;
		this.length =
			(read === null ? 0 : readLength(read)) + statusLine.length + (inPlace?.length ?? 0);
		this.notes = notes;
		this.opened = opened === null ? null : { ...opened, kept: inPlace };
		this.#place = place;
		this.record = read;
		const shown = goingOn(snapshot);
		this.snapshot =
			read === null || read === record
				? shown
				: {
						...shown,
						conversation: startingWith(shown.conversation, read.conversation) ?? read.conversation,
						placeholderHeight: placeholderHeight(read.unread),
					};
	}

	/** The same with no more of it than `text` says. */
	within(text: KeptText): KeptConversation {
		return new KeptConversation(this, text, this.#place);
	}
}
