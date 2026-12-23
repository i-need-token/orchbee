import type {
	AgentConversation,
	AgentConversationSource,
	ConversationContent,
	ConversationContentReference,
	ConversationLink,
} from '../agent-conversation-model';
import { LiveTranscript, type LiveTranscriptClient } from '../agent-transcripts';
import type { LiveSubagentRecords } from './agent-conversation-live-contract';
import { readRecord } from './readRecord';

/** What reads the records of the subagents of one conversation: its own reader, and where they are. */
export interface SubagentRecordReader {
	readonly client: LiveTranscriptClient;
	readonly records: LiveSubagentRecords;
	readonly source: AgentConversationSource;
	readonly workspace: string | null;
}

/** Reads what a subagent's conversation names in the record it came from. */
export type SubagentContentReader = (
	reference: ConversationContentReference,
) => Promise<ConversationContent>;

/**
 * Follows a subagent's own record: `read` takes the conversation in it, again each time more of it is
 * read, and null where it cannot be read, which may be before this returns. What this returns ends
 * the follow.
 */
export function readSubagentRecord(
	{ client, records, source, workspace }: SubagentRecordReader,
	link: ConversationLink,
	read: (own: AgentConversation | null, content: SubagentContentReader) => void,
): () => void {
	const content: SubagentContentReader = ({ token }) => transcript.readContent(token);
	const transcript = new LiveTranscript(
		client,
		source,
		{ id: link.id, title: null, workspace },
		{ conversation: (own) => read(own, content), failed: () => read(null, content) },
	);
	const stopReading = readRecord(
		records.follow(link),
		({ endsAt, file, size }) => transcript.update(file, size, endsAt),
		() => read(null, content),
	);
	return () => {
		stopReading();
		transcript.dispose();
	};
}
