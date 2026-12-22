import type { ConversationLink } from '../agent-conversation-model';
import type {
	LiveConversation,
	LiveConversationFeed,
	LiveSubagentRecords,
} from './agent-conversation-live-contract';
import { readRecord } from './readRecord';
import { RecordConversation } from './RecordConversation';

interface SubagentReading {
	readonly link: ConversationLink;
	/** The conversation that started it. */
	readonly main: LiveConversationFeed;
	/** Whether it shows as a conversation of its own, its own subagents' cards included. */
	readonly opened: boolean;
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
 * window follows until what this returns is called. One that has written no record yet is waited for.
 */
export function readSubagent(
	{ link, main, opened, subagents }: SubagentReading,
	listener: SubagentReadingListener,
): () => void {
	const { source, workspace } = main.current().conversation;
	const conversation = new RecordConversation({
		act: null,
		activity: 'unknown',
		context: { id: link.id, workspace },
		source,
		subagents: opened ? subagents : null,
		endings: [],
		handBack: () => undefined,
		inAgentBox: null,
		noteEnding: () => undefined,
		noteRewind: () => undefined,
		noteTurnEnd: () => undefined,
		rewinds: [],
		takes: { commands: false, trust: false },
		turnEnds: new Map(),
	});
	const stopReading = conversation.subscribe(() => {
		const reading = conversation.getSnapshot();
		if (reading.kind === 'shown') listener.shown(conversation, reading.feed);
		else if (reading.kind === 'failed') listener.unreadable();
	});
	const stopFollowing = readRecord(
		subagents.follow(link),
		(record) => conversation.update(record),
		() => listener.unreadable(),
	);
	return () => {
		stopFollowing();
		stopReading();
		conversation.dispose();
	};
}
