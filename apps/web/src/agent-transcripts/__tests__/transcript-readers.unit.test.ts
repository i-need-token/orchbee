import { describe, expect, it } from 'vitest';

import type {
	AgentConversation,
	ConversationEntry,
	ConversationText,
	ConversationToolStep,
	ConversationTurn,
} from '../../agent-conversation-model';
import { AntigravityTranscript } from '../AntigravityTranscript';
import { ClaudeCodeTranscript } from '../ClaudeCodeTranscript';
import { CodexTranscript } from '../CodexTranscript';
import { readJsonlLines, type JsonlLine } from '../jsonl-lines';
import { readContent } from '../transcript-content';
import type { TranscriptContext, TranscriptReader } from '../transcript-reader';

const CONTEXT: TranscriptContext = { id: null, partial: false, title: null, workspace: null };

function transcript(records: readonly (object | string)[]): Blob {
	const lines = records.map((record) =>
		typeof record === 'string' ? record : JSON.stringify(record),
	);
	return new Blob([`${lines.join('\n')}\n`]);
}

async function read(reader: TranscriptReader, blob: Blob): Promise<AgentConversation> {
	await readJsonlLines(blob, (line) => reader.read(line));
	return reader.finish();
}

function text(value: ConversationText | null | undefined): string | null {
	if (value === null || value === undefined) return null;
	return value.kind === 'inline' ? value.text : value.preview;
}

function turnsOf(entries: readonly ConversationEntry[]): ConversationTurn[] {
	return entries.filter((entry): entry is ConversationTurn => entry.kind === 'turn');
}

function stepsOf(turn: ConversationTurn | undefined): ConversationToolStep[] {
	return (turn?.items ?? []).filter((item): item is ConversationToolStep => item.kind === 'tool');
}

describe('reading JSON Lines', () => {
	it('hands each line with the bytes it spans and skips a line that starts before the read', async () => {
		const blob = new Blob(['é1\r\nbb\nccc']);
		const all: JsonlLine[] = [];
		await readJsonlLines(blob, (line) => all.push(line));
		expect(all).toEqual([
			{ end: 3, start: 0, text: 'é1' },
			{ end: 7, start: 5, text: 'bb' },
			{ end: 11, start: 8, text: 'ccc' },
		]);
		const fromLineStart: string[] = [];
		await readJsonlLines(blob, (line) => fromLineStart.push(line.text), { from: 5 });
		expect(fromLineStart).toEqual(['bb', 'ccc']);
		const fromInsideLine: string[] = [];
		await readJsonlLines(blob, (line) => fromInsideLine.push(line.text), { from: 6 });
		expect(fromInsideLine).toEqual(['ccc']);
	});
});

describe('Claude Code transcripts', () => {
	const base = { cwd: '/work', sessionId: 'session', timestamp: '2026-01-01T00:00:00.000Z' };
	const user = (uuid: string, parentUuid: string | null, content: unknown): object => ({
		...base,
		message: { content, role: 'user' },
		parentUuid,
		type: 'user',
		uuid,
	});
	const assistant = (uuid: string, parentUuid: string, id: string, content: unknown[]): object => ({
		...base,
		message: { content, id, role: 'assistant', stop_reason: 'end_turn' },
		parentUuid,
		type: 'assistant',
		uuid,
	});

	it('follows the chain the last message ends and shows a rewound branch where it starts', async () => {
		const conversation = await read(
			new ClaudeCodeTranscript(CONTEXT),
			transcript([
				user('u1', null, 'first'),
				assistant('a1', 'u1', 'm1', [{ text: 'one', type: 'text' }]),
				user('u2', 'a1', 'abandoned'),
				assistant('a2', 'u2', 'm2', [{ text: 'two', type: 'text' }]),
				user('u3', 'a1', 'kept'),
				assistant('a3', 'u3', 'm3', [{ text: 'three', type: 'text' }]),
			]),
		);
		const [first, separator, kept] = conversation.entries;
		expect(first?.kind === 'turn' ? text(first.prompt?.text) : null).toBe('first');
		expect(separator?.kind === 'separator' ? separator.separator : null).toBe('rewind');
		expect(
			separator?.kind === 'separator' ? separator.turns.map((turn) => text(turn.prompt?.text)) : [],
		).toEqual(['abandoned']);
		expect(kept?.kind === 'turn' ? text(kept.prompt?.text) : null).toBe('kept');
		expect(kept?.kind === 'turn' ? kept.ending : null).toBe('completed');
	});

	it('pairs a result with its call by id and keeps one copy of a record written twice', async () => {
		const call = assistant('a1', 'u1', 'm1', [
			{ id: 'call-1', input: { command: 'make test' }, name: 'Bash', type: 'tool_use' },
		]);
		const result = user('u2', 'a1', [
			{
				content: 'Exit code 2\nfailed',
				is_error: true,
				tool_use_id: 'call-1',
				type: 'tool_result',
			},
		]);
		const conversation = await read(
			new ClaudeCodeTranscript(CONTEXT),
			transcript([user('u1', null, 'test it'), call, call, result, result]),
		);
		const steps = stepsOf(turnsOf(conversation.entries)[0]);
		expect(steps).toHaveLength(1);
		expect(steps[0]?.status).toBe('failed');
		expect(steps[0]?.command).toEqual({
			commandLine: 'make test',
			exitCode: 2,
			workingDirectory: null,
		});
		expect(text(steps[0]?.output)).toContain('failed');
	});

	it('shows a record it does not know, or a line that is not JSON, and reads it back', async () => {
		const unknown = { ...base, parentUuid: 'u1', type: 'brand-new-record', uuid: 'x1' };
		const blob = transcript([user('u1', null, 'hello'), unknown, '{not json']);
		const conversation = await read(new ClaudeCodeTranscript(CONTEXT), blob);
		const unrecognized = turnsOf(conversation.entries).flatMap((turn) => turn.unrecognized);
		expect(unrecognized.map(({ typeName }) => typeName)).toEqual([
			'brand-new-record',
			'invalid-line',
		]);
		const [record, line] = unrecognized;
		expect(await readContent(blob, record?.record.token ?? '')).toEqual({
			kind: 'read',
			text: JSON.stringify(unknown, null, 2),
		});
		expect(await readContent(blob, line?.record.token ?? '')).toEqual({
			kind: 'read',
			text: '{not json',
		});
	});
});

describe('Codex rollouts', () => {
	const line = (type: string, payload: object): object => ({
		payload,
		timestamp: '2026-01-01T00:00:00.000Z',
		type,
	});
	const completed = (item: object): object =>
		line('event_msg', {
			completed_at_ms: 2_000,
			item,
			started_at_ms: 1_000,
			thread_id: 'thread',
			turn_id: 'turn-1',
			type: 'item_completed',
		});

	it('shows recorded items once, without the calls that an item stands for', async () => {
		const conversation = await read(
			new CodexTranscript(CONTEXT),
			transcript([
				line('session_meta', { cwd: '/work', id: 'thread' }),
				line('event_msg', { turn_id: 'turn-1', type: 'task_started' }),
				completed({
					content: [{ text: 'wait a bit', type: 'text' }],
					id: 'i1',
					type: 'UserMessage',
				}),
				line('response_item', {
					arguments: '{}',
					call_id: 'c1',
					name: 'sleep',
					type: 'function_call',
				}),
				completed({ durationMs: 5, id: 'c1', kind: 'clock.sleep', type: 'Extension' }),
				line('response_item', {
					arguments: '{}',
					call_id: 'c2',
					name: 'send_message',
					type: 'function_call',
				}),
				line('response_item', { call_id: 'c2', output: 'sent', type: 'function_call_output' }),
				completed({
					content: [{ text: 'done', type: 'Text' }],
					id: 'i2',
					phase: 'final_answer',
					type: 'AgentMessage',
				}),
				line('event_msg', { duration_ms: 3_000, turn_id: 'turn-1', type: 'task_complete' }),
			]),
		);
		const [turn] = turnsOf(conversation.entries);
		expect(text(turn?.prompt?.text)).toBe('wait a bit');
		expect(
			stepsOf(turn).map(({ action, status, toolName }) => ({ action, status, toolName })),
		).toEqual([
			{ action: 'other', status: 'succeeded', toolName: 'clock.sleep' },
			{ action: 'subagent', status: 'succeeded', toolName: 'send_message' },
		]);
		expect(turn?.ending).toBe('completed');
		expect(turn?.durationMs).toBe(3_000);
		expect(conversation.workspace).toBe('/work');
	});

	it('reads a rollout written before items from its messages and calls', async () => {
		const conversation = await read(
			new CodexTranscript(CONTEXT),
			transcript([
				line('response_item', {
					content: [{ text: 'list it', type: 'input_text' }],
					role: 'user',
					type: 'message',
				}),
				line('response_item', {
					arguments: JSON.stringify({ command: ['bash', '-lc', 'ls -la'] }),
					call_id: 'c1',
					name: 'shell',
					type: 'function_call',
				}),
				line('response_item', {
					call_id: 'c1',
					output: JSON.stringify({ metadata: { exit_code: 2 }, output: 'no such file' }),
					type: 'function_call_output',
				}),
				line('response_item', {
					content: [{ text: 'It failed.', type: 'output_text' }],
					role: 'assistant',
					type: 'message',
				}),
			]),
		);
		const [turn] = turnsOf(conversation.entries);
		expect(text(turn?.prompt?.text)).toBe('list it');
		const [step] = stepsOf(turn);
		expect(step?.status).toBe('failed');
		expect(step?.command?.commandLine).toBe('ls -la');
		expect(text(step?.output)).toBe('no such file');
		expect(turn?.items.at(-1)?.kind).toBe('assistant-message');
	});
});

describe('Antigravity transcripts', () => {
	const record = (step: number, type: string, fields: object = {}): object => ({
		created_at: '2026-01-01T00:00:00Z',
		source: 'MODEL',
		status: 'DONE',
		step_index: step,
		type,
		...fields,
	});

	it("pairs a response's i-th call with the record at its step plus 1 plus i", async () => {
		const conversation = await read(
			new AntigravityTranscript(CONTEXT),
			transcript([
				record(0, 'USER_INPUT', { content: '<USER_REQUEST>\nfix it\n</USER_REQUEST>' }),
				record(1, 'PLANNER_RESPONSE', {
					tool_calls: [
						{ args: { Path: 'a.ts' }, name: 'read_file' },
						{ args: { CommandLine: 'npm test' }, name: 'run_command' },
					],
				}),
				record(2, 'GENERIC', { content: 'Created At: x\n1: const a = 1;' }),
				record(3, 'GENERIC', { content: 'tests failed\nExit status 1' }),
				record(4, 'PLANNER_RESPONSE', { content: 'The tests fail.' }),
			]),
		);
		const [turn] = turnsOf(conversation.entries);
		expect(text(turn?.prompt?.text)).toBe('fix it');
		expect(stepsOf(turn).map(({ action, status }) => ({ action, status }))).toEqual([
			{ action: 'read', status: 'succeeded' },
			{ action: 'run', status: 'failed' },
		]);
		expect(text(stepsOf(turn)[0]?.output)).toBe('1: const a = 1;');
		expect(turn?.ending).toBe('completed');
	});

	it('ends a turn as interrupted where the next message cuts its call short', async () => {
		const conversation = await read(
			new AntigravityTranscript(CONTEXT),
			transcript([
				record(0, 'USER_INPUT', { content: '<USER_REQUEST>build</USER_REQUEST>' }),
				record(1, 'PLANNER_RESPONSE', {
					tool_calls: [{ args: { CommandLine: 'make' }, name: 'run_command' }],
				}),
				record(3, 'USER_INPUT', { content: '<USER_REQUEST>stop</USER_REQUEST>' }),
			]),
		);
		const [cut, next] = turnsOf(conversation.entries);
		expect(cut?.ending).toBe('interrupted');
		expect(stepsOf(cut)[0]?.status).toBe('interrupted');
		expect(text(next?.prompt?.text)).toBe('stop');
	});
});
