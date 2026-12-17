import { describe, expect, it } from 'vitest';

import type {
	AgentConversation,
	BackgroundTask,
	ConversationSubagentState,
	ConversationTurn,
} from '../../agent-conversation-model';
import type { LiveTranscriptClient } from '../../agent-transcripts';
import { SubagentStates } from '../SubagentStates';

const nothing = (): undefined => undefined;

/** A subagent the main conversation leaves open since it was set to work at `startedAt`. */
function open(id: string, startedAt: number): BackgroundTask {
	return {
		canStop: false,
		conversation: { id },
		endsAt: null,
		id,
		kind: 'subagent',
		nextFireAt: null,
		startedAt,
		state: 'unknown',
		stepId: `step-${id}`,
		title: id,
	};
}

function ownRecord(ending: ConversationTurn['ending']): AgentConversation {
	return {
		background: [],
		entries: [
			{
				continued: false,
				durationMs: null,
				ending,
				id: 't1',
				items: [],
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

/** The states of a conversation's subagents, whose own records say what `says` hands them. */
function watched(): {
	readonly followed: ReadonlySet<string>;
	readonly reads: readonly string[];
	readonly says: (id: string, ending: ConversationTurn['ending']) => void;
	readonly states: SubagentStates;
	readonly told: () => Record<string, ConversationSubagentState>;
} {
	const followed = new Set<string>();
	const reads: string[] = [];
	const readings = new Map<string | null, Parameters<LiveTranscriptClient['live']>[2]>();
	let told: ReadonlyMap<string, ConversationSubagentState> = new Map();
	const file = { read: () => Promise.resolve(new Uint8Array(0)) };
	const states = new SubagentStates({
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
					getSnapshot: () => ({ file, kind: 'file', size: 0 }),
					subscribe: () => nothing,
				};
			},
		},
		source: 'antigravity',
		told: (next) => {
			told = next;
		},
		workspace: null,
	});
	return {
		followed,
		reads,
		says: (id, ending) => readings.get(id)?.conversation(ownRecord(ending), 'final'),
		states,
		told: () => Object.fromEntries(told),
	};
}

describe('subagents whose states their conversation leaves open', () => {
	it('reads each one’s own record until it says how the subagent ended, and again once it is set to work', () => {
		const { followed, reads, says, states, told } = watched();
		states.watch([open('a', 1), open('b', 2), { ...open('c', 3), state: 'running' }]);
		// The conversation tells of the last itself.
		expect(followed).toEqual(new Set(['a', 'b']));
		says('a', 'completed');
		says('b', 'unfinished');
		expect(told()).toEqual({ 'step-a': 'idle', 'step-b': 'running' });
		expect([...followed]).toEqual(['b']);

		states.watch([open('a', 1), open('b', 2)]);
		expect(reads).toHaveLength(2);
		states.watch([open('a', 9), open('b', 2)]);
		expect(told()).toEqual({ 'step-b': 'running' });
		says('a', 'interrupted');
		says('b', 'failed');
		expect(told()).toEqual({ 'step-a': 'stopped', 'step-b': 'failed' });
		expect(followed.size).toBe(0);

		states.watch([open('a', 10)]);
		states.dispose();
		expect(followed.size).toBe(0);
	});

	it('reads them all, the last set to work first, without following them all at once', () => {
		const { followed, reads, says, states, told } = watched();
		const ids = Array.from({ length: 30 }, (_, index) => `agent-${String(index)}`);
		states.watch(ids.map((id, index) => open(id, index)));
		expect(followed.size).toBeLessThan(ids.length);
		expect(reads[0]).toBe(ids.at(-1));
		while (followed.size > 0) for (const id of followed) says(id, 'completed');
		expect(reads).toHaveLength(ids.length);
		expect(new Set(reads)).toEqual(new Set(ids));
		expect(Object.keys(told())).toHaveLength(ids.length);
	});
});
