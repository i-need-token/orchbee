import type { ConversationLink } from '../agent-conversation-model';
import type {
	LiveConversation,
	LiveConversationFeed,
	LiveSubagentRecords,
} from './agent-conversation-live-contract';
import { RecordConversation } from './RecordConversation';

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
	main: LiveConversationFeed,
	subagents: LiveSubagentRecords,
	link: ConversationLink,
	listener: SubagentReadingListener,
): () => void {
	const { source, workspace } = main.current().conversation;
	const follow = subagents.follow(link);
	const conversation = new RecordConversation({
		act: null,
		activity: 'unknown',
		context: { id: link.id, workspace },
		source,
	});
	const stopReading = conversation.subscribe(() => {
		const reading = conversation.getSnapshot();
		if (reading.kind === 'shown') listener.shown(conversation, reading.feed);
		else if (reading.kind === 'failed') listener.unreadable();
	});
	const take = (): void => {
		const record = follow.getSnapshot();
		if (record.kind === 'file') conversation.update(record.file, record.size);
		else if (record.kind === 'unreadable') listener.unreadable();
	};
	const stopFollowing = follow.subscribe(take);
	take();
	return () => {
		stopFollowing();
		stopReading();
		follow.close();
		conversation.dispose();
	};
}
