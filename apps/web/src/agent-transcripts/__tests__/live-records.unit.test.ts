import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { AgentConversation, ConversationEntry } from '../../agent-conversation-model';
import { AntigravityTranscript } from '../AntigravityTranscript';
import { readJsonlLines } from '../jsonl-lines';
import { LiveTranscript, type LiveRecordFile } from '../LiveTranscript';
import { endOfReading, readLength, type ReadConversation } from '../read-conversation';
import { SharedTranscriptClient } from '../SharedTranscriptClient';

type Hear = (event: { readonly data: unknown }) => void;

/** The worker's own code, on this thread; each message goes there and back as a copy. */
const thread = { answers: new Set<Hear>(), ended: 0, hears: (_event: { data: unknown }) => {} };

class WorkerHere {
	addEventListener(_kind: string, hear: Hear): void {
		thread.answers.add(hear);
	}
	removeEventListener(_kind: string, hear: Hear): void {
		thread.answers.delete(hear);
	}
	postMessage(message: unknown): void {
		const data: unknown = structuredClone(message);
		queueMicrotask(() => thread.hears({ data }));
	}
	terminate(): void {
		thread.ended += 1;
	}
}

beforeAll(async () => {
	vi.stubGlobal('Worker', WorkerHere);
	vi.stubGlobal('addEventListener', (_kind: string, hear: Hear) => {
		thread.hears = hear;
	});
	vi.stubGlobal('postMessage', (message: unknown) => {
		const data: unknown = structuredClone(message);
		for (const answer of thread.answers) answer({ data });
	});
	await import('../transcript-worker');
});

afterAll(() => {
	vi.unstubAllGlobals();
});

/**
 * A record of Antigravity CLI's of so many `turns`: a message, two commands with what they printed,
 * about 15 KB each, and an answer.
 */
function recordOf(turns: number, folder = 'work'): Uint8Array<ArrayBuffer> {
	const lines: string[] = [];
	const write = (type: string, about: object): void => {
		const at = new Date(Date.UTC(2026, 0, 1) + lines.length * 1000).toISOString();
		const step = { created_at: at, status: 'DONE', step_index: lines.length, type };
		lines.push(JSON.stringify({ ...step, ...about }));
	};
	for (let turn = 1; turn <= turns; turn += 1) {
		const name = `${folder}/part-${String(turn)}`;
		write('USER_INPUT', { content: `<USER_REQUEST>\nLook at ${name}\n</USER_REQUEST>` });
		for (const command of [`ls ${name}`, `cat ${name}/é.txt`]) {
			const call = { args: { CommandLine: command }, name: 'run_command' };
			write('PLANNER_RESPONSE', { content: '', tool_calls: [call] });
			const printed = `${command} printed this.\n`.repeat(400);
			write('GENERIC', { content: `Command exited with code 0.\n\nCommand output:\n${printed}` });
		}
		write('PLANNER_RESPONSE', { content: `${name} is as it should be.\n`.repeat(12) });
	}
	return new TextEncoder().encode(`${lines.join('\n')}\n`);
}

/** The conversation that one read of all the `bytes` gives, with nothing kept from before. */
async function readWhole(bytes: Uint8Array<ArrayBuffer>): Promise<AgentConversation> {
	const reader = new AntigravityTranscript({
		id: 'conversation',
		partial: false,
		title: null,
		workspace: null,
	});
	await readJsonlLines(new Blob([bytes]), (line) => reader.read(line));
	return reader.finish();
}

/**
 * Reads a record as the window does, going on from what it knew of it before, until all of it is
 * read: each conversation it told, with what it left out at the start, and how much it asked for.
 */
async function follow(
	bytes: Uint8Array<ArrayBuffer>,
	known: ReadConversation | null,
	reader = new SharedTranscriptClient(),
) {
	const told: { readonly entries: readonly ConversationEntry[]; readonly unread: number }[] = [];
	const asked: number[] = [];
	const file: LiveRecordFile = {
		read: (start, end) => {
			asked.push(end - start);
			return Promise.resolve(bytes.slice(start, end));
		},
		readPart: () => Promise.resolve(null),
	};
	const share = reader.share();
	const live = new LiveTranscript(
		share,
		'antigravity',
		{ title: null, workspace: null },
		{
			conversation: ({ entries }, unread) => told.push({ entries, unread }),
			failed: () => {
				throw new Error('The record did not read.');
			},
		},
		known,
	);
	live.update('conversation', file, bytes.length, null);
	await vi.waitFor(() => {
		if (told.at(-1)?.unread !== 0) throw new Error('All of the record is not read yet.');
	});
	const read = live.read();
	live.dispose();
	share.dispose();
	if (read === null) throw new Error('Nothing was read.');
	return { asked, read, told };
}

describe('a record that grows, read in parts', () => {
	it('shows its end first, from a message on, and then all of it as one read gives it', async () => {
		const bytes = recordOf(60);
		const { entries } = await readWhole(bytes);

		const { told } = await follow(bytes, null);

		const [end] = told;
		expect(end?.unread).toBeGreaterThan(0);
		expect(end?.entries[0]).toMatchObject({ prompt: { kind: 'user-message' } });
		expect(end?.entries).toEqual(entries.slice(-(end?.entries.length ?? 0)));
		expect(told.at(-1)?.entries).toEqual(entries);
	});

	it('goes on from what was kept of it, at every step the conversation that one read gives', async () => {
		const before = await follow(recordOf(40), null);
		const bytes = recordOf(42);
		const { entries } = await readWhole(bytes);
		const { read } = before;
		const length = readLength(read);
		const place = read.conversation.entries[20]?.id ?? null;
		const kept = [
			read,
			endOfReading(read, { end: length / 10, most: length / 10 }, null),
			endOfReading(read, { end: length / 10, most: length }, place),
		];
		expect(kept[1]?.conversation.entries.length).toBeLessThan(6);
		expect(kept[2]?.conversation.entries[0]?.id).toBe(place);

		for (const known of kept) {
			const { asked, told } = await follow(bytes, known);
			expect(asked[0]).toBeLessThan(bytes.length / 5);
			for (const each of told) {
				const end = entries.slice(-each.entries.length);
				expect(each.entries).toEqual(each.unread === 0 ? entries : end);
			}
			// What the person sees from before stays the same objects, for the view to keep its rows.
			expect(told[0]?.entries[0]).toBe(known.conversation.entries[0]);
		}
	});

	it('asks for nothing of one that stands as it did', async () => {
		const bytes = recordOf(5);
		const { read } = await follow(bytes, null);
		const { asked, told } = await follow(bytes, read);
		expect(asked).toEqual([]);
		expect(told).toEqual([{ entries: read.conversation.entries, unread: 0 }]);
	});

	it('shares one worker with the others, which ends once none of them is read any more', async () => {
		const reader = new SharedTranscriptClient();
		const records = [recordOf(3, 'one'), recordOf(4, 'another')];
		const { ended } = thread;
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
		try {
			const all = await Promise.all(records.map((bytes) => follow(bytes, null, reader)));
			for (const [index, bytes] of records.entries()) {
				expect(all[index]?.read.conversation).toEqual(await readWhole(bytes));
			}
			expect(thread.ended).toBe(ended);
			vi.advanceTimersByTime(60_000);
			expect(thread.ended).toBe(ended + 1);
		} finally {
			vi.useRealTimers();
		}
	});
});
