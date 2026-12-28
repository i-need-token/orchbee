import type {
	AgentConversation,
	ConversationToolStep,
	ConversationTurn,
} from '../../agent-conversation-model';
import type { LiveTranscriptClient } from '../../agent-transcripts';
import type { SubagentRecordReader } from '../readSubagentRecord';

const nothing = (): undefined => undefined;

/** One of the Agent's calls, under way where `about` does not say otherwise. */
export function step(id: string, about: Partial<ConversationToolStep>): ConversationToolStep {
	return {
		action: 'run',
		backgroundId: null,
		changes: [],
		command: null,
		durationMs: null,
		failure: null,
		id,
		images: [],
		input: null,
		kind: 'tool',
		matches: null,
		message: null,
		output: null,
		outputCut: null,
		plan: null,
		readRange: null,
		schedule: null,
		scope: null,
		server: null,
		sources: [],
		status: 'running',
		subagent: null,
		subject: null,
		target: null,
		time: null,
		toolName: 'run_command',
		...about,
	};
}

/** A call under way that runs `commandLine`. */
export function runs(commandLine: string): ConversationToolStep {
	return step(commandLine, {
		command: {
			commandLine,
			description: null,
			exitCode: null,
			exitNote: null,
			stdin: [],
			workingDirectory: null,
		},
	});
}

/** A conversation of one turn, as a subagent's record holds it. */
export function ownRecord(
	ending: ConversationTurn['ending'],
	items: ConversationTurn['items'] = [],
): AgentConversation {
	return {
		background: [],
		context: null,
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
		lastStep: null,
		nextMessage: null,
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
						getSnapshot: () => ({
							kind: 'file',
							record: { agentStartedAt, endsAt: null, file, size: 0 },
						}),
						subscribe: () => nothing,
					};
				},
			},
			source: 'antigravity',
			workspace: null,
		},
		reads,
		says: (id, own) =>
			readings
				.get(id)
				?.conversation({ conversation: own, digests: [], endsAt: null, size: 0 }, 'final'),
	};
}
