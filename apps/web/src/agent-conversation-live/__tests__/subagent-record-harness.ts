import type { AgentConversation, ConversationTurn } from '../../agent-conversation-model';
import type { LiveTranscriptClient } from '../../agent-transcripts';
import type { SubagentRecordReader } from '../readSubagentRecord';

const nothing = (): undefined => undefined;

/** A conversation of one turn, as a subagent's record holds it. */
export function ownRecord(
	ending: ConversationTurn['ending'],
	items: ConversationTurn['items'] = [],
): AgentConversation {
	return {
		background: [],
		entries: [
			{
				continued: false,
				durationMs: null,
				ending,
				id: 't1',
				items,
				kind: 'turn',
				prompt: null,
				startedAt: null,
				unrecognized: [],
			},
		],
		id: 'subagent',
		parent: null,
		pullRequest: null,
		source: 'antigravity',
		title: null,
		truncatedStart: false,
		workspace: null,
	};
}

/** The records of a conversation's subagents, each of which holds what `says` hands it last. */
export function subagentRecords(agentStartedAt: number | null): {
	/** The subagents whose records are followed now, and each follow so far. */
	readonly followed: ReadonlySet<string>;
	readonly reads: readonly string[];
	readonly reader: SubagentRecordReader;
	readonly says: (id: string, own: AgentConversation) => void;
} {
	const followed = new Set<string>();
	const reads: string[] = [];
	const readings = new Map<string | null, Parameters<LiveTranscriptClient['live']>[2]>();
	const file = {
		read: () => Promise.resolve(new Uint8Array(0)),
		readPart: () => Promise.resolve(null),
	};
	return {
		followed,
		reader: {
			client: {
				live: (_source, { id }, listener) => {
					readings.set(id, listener);
					return { bytes: nothing, cancel: nothing, tail: nothing };
				},
				readContent: () => Promise.resolve({ kind: 'unreadable' }),
			},
			records: {
				follow: ({ id }) => {
					followed.add(id);
					reads.push(id);
					return {
						close: () => followed.delete(id),
						getSnapshot: () => ({ kind: 'file', record: { agentStartedAt, file, size: 0 } }),
						subscribe: () => nothing,
					};
				},
			},
			source: 'antigravity',
			workspace: null,
		},
		reads,
		says: (id, own) => readings.get(id)?.conversation(own, 'final'),
	};
}
