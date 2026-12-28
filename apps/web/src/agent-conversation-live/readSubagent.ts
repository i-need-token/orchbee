import type { ConversationLink } from '../agent-conversation-model';
import type {
	LiveConversation,
	LiveConversationFeed,
	LiveKeptConversation,
	LiveRecordReader,
	LiveSubagentRecords,
} from './agent-conversation-live-contract';
import { readRecord } from './readRecord';
import { RecordConversation } from './RecordConversation';
import { NOTHING_REMEMBERED } from './nothing-remembered';

interface SubagentReading {
	/** The conversation as it showed last, to go on from; null for one that did not. */
	readonly kept: LiveKeptConversation | null;
	readonly link: ConversationLink;
	/** The conversation that started it. */
	readonly main: LiveConversationFeed;
	/** Whether it shows as a conversation of its own, its own subagents' cards included. */
	readonly opened: boolean;
	readonly reader: LiveRecordReader;
	readonly subagents: LiveSubagentRecords;
}

interface SubagentReadingListener {
	/** The record's first part is read; the feed goes on with the rest and with what is written later. */
	shown(conversation: LiveConversation, feed: LiveConversationFeed): void;
	/** The record cannot be read, now or any more. */
	unreadable(): void;
}

/**
 * Reads the conversation of a subagent the `main` conversation started from its own record, which the
 * window follows until what this returns is called. One that has written no record yet is waited for,
 * and one that was `kept` shows before this returns.
 */
export function readSubagent(
	{ kept, link, main, opened, reader, subagents }: SubagentReading,
	listener: SubagentReadingListener,
): () => void {
	const { source, workspace } = main.current().conversation;
	const conversation = new RecordConversation({
		...NOTHING_REMEMBERED,
		act: null,
		activity: 'unknown',
		context: { id: link.id, workspace },
		kept,
		reader,
		source,
		subagents: opened ? subagents : null,
		takes: { commands: false, controlC: false, trust: false },
	});
	const tell = (): void => {
		const reading = conversation.getSnapshot();
		if (reading.kind === 'shown') listener.shown(conversation, reading.feed);
		else if (reading.kind === 'failed') listener.unreadable();
	};
	const stopReading = conversation.subscribe(tell);
	tell();
	const stopFollowing = readRecord(
		subagents.follow(link),
		(record) => conversation.update(link.id, record),
		() => listener.unreadable(),
	);
	return () => {
		stopFollowing();
		stopReading();
		conversation.dispose();
	};
}
