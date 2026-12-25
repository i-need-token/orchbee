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
import { ForkedRecordFile } from '../ForkedRecordFile';
import { readJsonlLines, type JsonlLine } from '../jsonl-lines';
import type { LiveRecordFile } from '../LiveTranscript';
import { contentTokenPart, readContent } from '../transcript-content';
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

	it('never takes a recap it wrote by itself for a turn that was cut short', async () => {
		const system = (uuid: string, parentUuid: string, subtype: string): object => ({
			...base,
			content: 'What was done.',
			parentUuid,
			subtype,
			type: 'system',
			uuid,
		});
		const conversation = await read(
			new ClaudeCodeTranscript(CONTEXT),
			transcript([
				user('u1', null, 'first'),
				assistant('a1', 'u1', 'm1', [{ text: 'one', type: 'text' }]),
				system('d1', 'a1', 'turn_duration'),
				system('r1', 'd1', 'away_summary'),
				user('u2', 'r1', 'second'),
				assistant('a2', 'u2', 'm2', [{ text: 'two', type: 'text' }]),
				system('d2', 'a2', 'turn_duration'),
			]),
		);
		expect(
			turnsOf(conversation.entries).map(({ ending, prompt }) => [text(prompt?.text), ending]),
		).toEqual([
			['first', 'completed'],
			[null, 'completed'],
			['second', 'completed'],
		]);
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
		expect(steps[0]?.command?.exitCode).toBe(2);
		expect(text(steps[0]?.output)).toContain('failed');
	});

	it('keeps in the background what Claude Code has not reported ended', async () => {
		const calls = [
			['c1', 'Bash', { command: 'npm run dev' }],
			['c2', 'Bash', { command: 'npm test' }],
			['c3', 'Agent', { description: 'review', prompt: 'Review it.' }],
			['c4', 'CronCreate', { cron: '0 9 * * *', prompt: 'Look again.' }],
		] as const;
		const results: readonly object[] = [
			{ backgroundTaskId: 'dev' },
			{ backgroundTaskId: 'test' },
			{ agentId: 'reviewer', status: 'async_launched' },
			{ humanSchedule: 'Every day at 09:00', id: 'cron', recurring: true },
		];
		const started = [
			user('u1', null, 'start them'),
			assistant(
				'a1',
				'u1',
				'm1',
				calls.map(([id, name, input]) => ({ id, input, name, type: 'tool_use' })),
			),
			...results.map((toolUseResult, index) => ({
				...user(`r${String(index)}`, index === 0 ? 'a1' : `r${String(index - 1)}`, [
					{ content: 'started', tool_use_id: calls[index]?.[0], type: 'tool_result' },
				]),
				toolUseResult,
			})),
			assistant('a2', 'r3', 'm2', [{ text: 'All started.', type: 'text' }]),
		];
		const notice = (uuid: string, parent: string, task: string, summary: string): object => ({
			...user(
				uuid,
				parent,
				`<task-notification>\n<task-id>${task}</task-id>\n<status>completed</status>\n<summary>${summary}</summary>\n</task-notification>`,
			),
			origin: { kind: 'task-notification' },
		});
		const left = async (...more: readonly object[]): Promise<unknown[]> => {
			const conversation = await read(
				new ClaudeCodeTranscript(CONTEXT),
				transcript([...started, ...more]),
			);
			return conversation.background.map(({ id, kind }) => [id, kind]);
		};
		expect(await left()).toEqual([
			['dev', 'command'],
			['test', 'command'],
			['reviewer', 'subagent'],
			['cron', 'schedule'],
		]);
		const done = notice(
			'n1',
			'a2',
			'test',
			'Background command "npm test" completed (exit code 0)',
		);
		// It only waits for what it started itself, and reports once more when that is over.
		const waits = notice(
			'n2',
			'n1',
			'reviewer',
			'Agent "review" is waiting on its own background work',
		);
		expect(await left(done, waits)).toEqual([
			['dev', 'command'],
			['reviewer', 'subagent'],
			['cron', 'schedule'],
		]);
		const resumed = notice(
			'n3',
			'n2',
			'dev',
			'Background command "npm run dev" didn\'t finish before the previous session ended',
		);
		expect(await left(done, waits, resumed)).toEqual([['cron', 'schedule']]);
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
		expect(stepsOf(turn).map(({ status, toolName }) => ({ status, toolName }))).toEqual([
			{ status: 'succeeded', toolName: 'clock.sleep' },
			{ status: 'succeeded', toolName: 'send_message' },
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

	it('keeps a subagent’s conversation apart from its parent’s, and what they tell each other', async () => {
		const start = Date.parse('2026-01-01T00:00:00Z') / 1_000;
		const encrypted = `gAAAAA${'b'.repeat(40)}`;
		const at = (second: number, type: string, payload: object): object => ({
			payload,
			timestamp: new Date((start + second) * 1_000 + 500).toISOString(),
			type,
		});
		const turn = (second: number, type: string, id: string, startedAt: number): object =>
			at(second, 'event_msg', { started_at: start + startedAt, turn_id: id, type });
		const told = (second: number, type: string, to: string, block: object): object => {
			const from = to === '/root' ? '/root/reviewer' : '/root';
			const header = `Message Type: ${type}\nTask name: ${to}\nSender: ${from}\nPayload:\n`;
			const content =
				'text' in block ? [{ text: `${header}${String(block.text)}` }] : [{ text: header }, block];
			return at(second, 'response_item', {
				author: from,
				content: content.map((part) => ({ type: 'input_text', ...part })),
				recipient: to,
				type: 'agent_message',
			});
		};
		const activity = (second: number, kind: string): object =>
			at(second, 'event_msg', {
				completed_at_ms: (start + second) * 1_000,
				item: {
					agent_path: '/root/reviewer',
					agent_thread_id: 'child',
					id: kind === 'started' ? 'c1' : `done-${String(second)}`,
					kind,
					type: 'SubAgentActivity',
				},
				started_at_ms: (start + second) * 1_000,
				turn_id: 'turn-1',
				type: 'item_completed',
			});

		const main = await read(
			new CodexTranscript(CONTEXT),
			transcript([
				at(0, 'session_meta', { id: 'main' }),
				turn(2, 'task_started', 'turn-1', 2),
				at(9, 'response_item', {
					arguments: JSON.stringify({ message: encrypted, task_name: 'reviewer' }),
					call_id: 'c1',
					name: 'spawn_agent',
					type: 'function_call',
				}),
				activity(10, 'started'),
				at(10, 'response_item', {
					call_id: 'c1',
					output: JSON.stringify({ task_name: '/root/reviewer' }),
					type: 'function_call_output',
				}),
				activity(30, 'completed'),
				told(30, 'FINAL_ANSWER', '/root', { text: 'It is fine.' }),
			]),
		);
		const [card] = stepsOf(turnsOf(main.entries)[0]);
		expect(card?.subagent?.state).toBe('idle');
		// How long it worked, which is not how long it took to start.
		expect(card?.durationMs).toBe(20_000);
		expect(text(card?.subagent?.task)).toBe('');
		expect(text(card?.subagent?.result)).toBe('It is fine.');
		const notice = turnsOf(main.entries)[0]?.items.find((item) => item.kind === 'notice');
		expect(text(notice?.text)).toBe('It is fine.');
		expect(notice?.task?.target).toEqual({ id: 'child', kind: 'subagent', name: 'reviewer' });

		const own = await read(
			new CodexTranscript(CONTEXT),
			transcript([
				at(10, 'session_meta', {
					id: 'child',
					parent_thread_id: 'main',
					timestamp: new Date(start * 1_000 + 10_500).toISOString(),
				}),
				at(10, 'session_meta', { id: 'main' }),
				turn(10, 'task_started', 'turn-1', 2),
				at(10, 'response_item', {
					content: [{ text: 'have it reviewed', type: 'input_text' }],
					role: 'user',
					type: 'message',
				}),
				turn(10, 'turn_aborted', 'turn-1', 2),
				turn(10, 'task_started', 'turn-2', 10),
				told(11, 'NEW_TASK', '/root/reviewer', { text: 'Review a.ts.' }),
				turn(12, 'task_complete', 'turn-2', 10),
				turn(40, 'task_started', 'turn-3', 40),
				told(41, 'NEW_TASK', '/root/reviewer', {
					encrypted_content: encrypted,
					type: 'encrypted_content',
				}),
			]),
		);
		const turns = turnsOf(own.entries);
		expect(own.parent).toEqual({ id: 'main' });
		expect(turns.map(({ ending, prompt }) => [ending, text(prompt?.text)])).toEqual([
			['completed', 'Review a.ts.'],
			['unfinished', null],
		]);
		const [more] = turns[1]?.items ?? [];
		expect(more?.kind === 'notice' ? more.task : null).toMatchObject({
			result: null,
			target: { kind: 'main' },
		});
		expect(JSON.stringify([main, own])).not.toContain('Message Type');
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

	const makes = record(1, 'PLANNER_RESPONSE', {
		tool_calls: [{ args: { CommandLine: 'make' }, name: 'run_command' }],
	});
	const refused = record(2, 'GENERIC', {
		error:
			'permission check failed for command "make": user denied permission to run command:\nmake',
		status: 'ERROR',
	});
	const canceled = record(2, 'GENERIC', { content: 'Step was canceled', status: 'CANCELED' });
	const begins = (about: object): object =>
		record(1, 'PLANNER_RESPONSE', { content: 'The first', ...about });
	it.each([
		{ how: 'finished', left: [begins({})], next: 2, now: 'completed', again: 'completed' },
		{
			how: 'stopped in the middle of an answer',
			left: [begins({ error: 'context canceled by user', status: 'ERROR' })],
			next: 2,
			now: 'interrupted',
			again: 'interrupted',
		},
		{
			how: 'stopped by a refusal',
			left: [makes, refused],
			next: 3,
			now: 'interrupted',
			again: 'interrupted',
		},
		{ how: 'left before an answer', left: [], next: 1, now: 'interrupted', again: 'unfinished' },
		{ how: 'left in a call', left: [makes], next: 3, now: 'interrupted', again: 'unfinished' },
		{
			how: 'left with its call canceled',
			left: [makes, canceled],
			next: 3,
			now: 'interrupted',
			again: 'unfinished',
		},
		{
			how: 'left with its answer canceled',
			left: [begins({ status: 'CANCELED' })],
			next: 2,
			now: 'interrupted',
			again: 'unfinished',
		},
		{ how: 'left at a step no line holds', left: [], next: 2, now: 'failed', again: 'unfinished' },
	])(
		'says of a turn $how that the person stopped it only where that is certain once agy started again',
		async ({ again, left, next, now }) => {
			const asked = (step: number): object =>
				record(step, 'USER_INPUT', { content: '<USER_REQUEST>build</USER_REQUEST>' });
			const restarted = record(next + 1, 'SYSTEM_MESSAGE', {
				content:
					'[Notice] All your subagents and background tasks have been stopped due to server restart.',
				source: 'SYSTEM',
			});
			const ending = async (after: readonly object[]) => {
				const lines = transcript([asked(0), ...left, asked(next), ...after]);
				const { entries } = await read(new AntigravityTranscript(CONTEXT), lines);
				return turnsOf(entries)[0]?.ending;
			};
			expect([await ending([]), await ending([restarted])]).toEqual([now, again]);
		},
	);

	it('tells a call the person declined, without what agy tells the model of it, from one that failed or that a rule or a hook blocked', async () => {
		const call = (step: number, command: string): object =>
			record(step, 'PLANNER_RESPONSE', {
				tool_calls: [{ args: { CommandLine: command }, name: 'run_command' }],
			});
		const conversation = await read(
			new AntigravityTranscript(CONTEXT),
			transcript([
				record(0, 'USER_INPUT', { content: '<USER_REQUEST>clean up</USER_REQUEST>' }),
				call(1, 'rm notes'),
				record(2, 'GENERIC', { error: 'exec: "rm": not found', status: 'ERROR' }),
				call(3, 'del notes'),
				record(4, 'GENERIC', {
					error:
						'permission check failed for command "del notes": user denied permission to run command:\ndel notes\nDo not attempt to circumvent this denial.',
					status: 'ERROR',
				}),
				call(5, 'del notes'),
				record(6, 'GENERIC', {
					error:
						'permission check failed for command "del notes": Permission denied for command(del notes). Matches user-configured deny rule.',
					status: 'ERROR',
				}),
				call(7, 'git push'),
				record(8, 'GENERIC', {
					error: 'tool call denied by pre-tool hook: Ask before you push.\nSee the rules.',
					status: 'ERROR',
				}),
			]),
		);
		expect(stepsOf(turnsOf(conversation.entries)[0])).toMatchObject([
			{ failure: null, output: { text: 'exec: "rm": not found' }, status: 'failed' },
			{ failure: null, output: null, status: 'denied' },
			{ failure: { text: 'Matches user-configured deny rule' }, status: 'blocked' },
			{ failure: { text: 'Ask before you push.' }, status: 'blocked' },
		]);
	});

	it('reads a turn the person stopped, and a compaction that went through or not, by what ended it', async () => {
		const conversation = await read(
			new AntigravityTranscript(CONTEXT),
			transcript([
				record(0, 'USER_INPUT', { content: '<USER_REQUEST>write a poem</USER_REQUEST>' }),
				record(1, 'PLANNER_RESPONSE', {
					content: 'The first line',
					error: 'context canceled by user',
					status: 'ERROR',
				}),
				record(2, 'USER_INPUT', { content: '<USER_REQUEST>\n/compact\n</USER_REQUEST>' }),
				record(3, 'CHECKPOINT', { content: 'What came before.' }),
				record(4, 'USER_INPUT', { content: '<USER_REQUEST>\n/compact\n</USER_REQUEST>' }),
				record(5, 'USER_INPUT', { content: '<USER_REQUEST>go on</USER_REQUEST>' }),
				// agy records a response with nothing in it as an error, and asks its model again.
				record(6, 'PLANNER_RESPONSE'),
				record(7, 'ERROR_MESSAGE', { content: 'model output error', source: 'SYSTEM' }),
				record(8, 'PLANNER_RESPONSE', { content: 'Done.' }),
				record(9, 'USER_INPUT', { content: '<USER_REQUEST>and on</USER_REQUEST>' }),
				record(10, 'PLANNER_RESPONSE'),
				record(11, 'ERROR_MESSAGE', { content: 'model output error', source: 'SYSTEM' }),
				// What reached agy later is no part of the turn the error ended, nor one cut short.
				record(12, 'SYSTEM_MESSAGE', { content: 'A note.', source: 'SYSTEM' }),
				record(13, 'USER_INPUT', { content: '<USER_REQUEST>last</USER_REQUEST>' }),
				record(14, 'PLANNER_RESPONSE', { content: 'Done.' }),
			]),
		);
		expect(turnsOf(conversation.entries).map(({ ending }) => ending)).toEqual([
			'interrupted',
			'completed',
			'interrupted',
			'completed',
			'failed',
			'completed',
			'completed',
		]);
	});

	it('goes on with a turn after agy compacted in it by itself, which nobody stopped there', async () => {
		const conversation = await read(
			new AntigravityTranscript(CONTEXT),
			transcript([
				record(0, 'USER_INPUT', { content: '<USER_REQUEST>build it</USER_REQUEST>' }),
				record(1, 'PLANNER_RESPONSE', {
					tool_calls: [{ args: { CommandLine: 'make' }, name: 'run_command' }],
				}),
				record(2, 'GENERIC', { content: 'Command exited with code 0.' }),
				record(3, 'CHECKPOINT', { content: 'What came before.' }),
				record(4, 'PLANNER_RESPONSE', { content: 'Built.' }),
				// The next message is too long for what is left, so agy compacts before it answers.
				record(5, 'USER_INPUT', { content: '<USER_REQUEST>and test it</USER_REQUEST>' }),
				record(6, 'CHECKPOINT', { content: 'What came before.' }),
				record(7, 'PLANNER_RESPONSE', { content: 'Tested.' }),
			]),
		);
		const cut = { compacted: true, continued: false, ending: 'completed' };
		const rest = { continued: true, ending: 'completed', prompt: null };
		expect(conversation.entries).toMatchObject([
			cut,
			{ separator: 'compaction' },
			rest,
			cut,
			{ separator: 'compaction' },
			rest,
		]);
	});

	it('tells a turn an error ended, which agy records only by the number it used up, from one the person stopped', async () => {
		const tried = (step: number, attempt: number): object =>
			record(step, 'ERROR_MESSAGE', {
				error: `API error (attempt ${String(attempt)}): Error 503, Message: Overloaded., Status: UNAVAILABLE, Details: []`,
				source: 'SYSTEM',
			});
		const conversation = await read(
			new AntigravityTranscript(CONTEXT),
			transcript([
				record(0, 'USER_INPUT', { content: '<USER_REQUEST>fails</USER_REQUEST>' }),
				tried(1, 1),
				tried(2, 2),
				// The last try failed at step 3.
				record(4, 'USER_INPUT', { content: '<USER_REQUEST>stopped while it waits</USER_REQUEST>' }),
				tried(5, 1),
				record(6, 'USER_INPUT', { content: '<USER_REQUEST>stopped at once</USER_REQUEST>' }),
				record(7, 'USER_INPUT', { content: '<USER_REQUEST>goes through</USER_REQUEST>' }),
				tried(8, 1),
				record(9, 'PLANNER_RESPONSE', { content: 'Done.' }),
			]),
		);
		const turns = turnsOf(conversation.entries);
		expect(turns.map(({ ending }) => ending)).toEqual([
			'failed',
			'interrupted',
			'interrupted',
			'completed',
		]);
		const [error] = turns[0]?.items ?? [];
		expect(error).toMatchObject({
			cause: 'server',
			text: { kind: 'inline', text: 'Overloaded. (503 UNAVAILABLE)' },
		});
	});

	it('keeps what a try had written when its connection broke until another try writes it anew', async () => {
		const broke = (step: number, content: string): readonly object[] => [
			record(step, 'PLANNER_RESPONSE', { content, error: 'read tcp: wsarecv', status: 'ERROR' }),
			record(step + 1, 'ERROR_MESSAGE', {
				error: 'API error (attempt 1): read tcp: wsarecv',
				source: 'SYSTEM',
			}),
		];
		const conversation = await read(
			new AntigravityTranscript(CONTEXT),
			transcript([
				record(0, 'USER_INPUT', { content: '<USER_REQUEST>goes through</USER_REQUEST>' }),
				...broke(1, 'The tot'),
				record(3, 'PLANNER_RESPONSE', { content: 'The total is 3.' }),
				record(4, 'USER_INPUT', { content: '<USER_REQUEST>fails</USER_REQUEST>' }),
				...broke(5, 'Then the t'),
				...broke(7, ''),
				// The last try failed at step 9.
				record(10, 'USER_INPUT', { content: '<USER_REQUEST>go on</USER_REQUEST>' }),
			]),
		);
		const [through, failed] = turnsOf(conversation.entries);
		expect(through?.ending).toBe('completed');
		expect(through?.items).toMatchObject([
			{ cause: 'network' },
			{ text: { text: 'The total is 3.' } },
		]);
		expect(failed?.ending).toBe('failed');
		expect(failed?.items).toMatchObject([
			{ text: { text: 'Then the t' } },
			{ cause: 'network' },
			{ cause: 'network' },
		]);
	});

	it('keeps a message sent into the turn under way in it, and ends a turn whose call the person stopped', async () => {
		const at = (second: number): string => `2026-12-22T08:48:${String(second).padStart(2, '0')}Z`;
		const call = (step: number, second: number): object =>
			record(step, 'PLANNER_RESPONSE', {
				created_at: at(second),
				tool_calls: [{ args: { CommandLine: 'sleep 9' }, name: 'run_command' }],
			});
		const ran = (step: number, status: string, from: number, to: number): object =>
			record(step, 'GENERIC', {
				content: `Created At: ${at(from)}\nCompleted At: ${at(to)}\nNo output from the command.`,
				created_at: at(from),
				status,
			});
		const said = (step: number, second: number, words: string): object =>
			record(step, 'USER_INPUT', {
				content: `<USER_REQUEST>${words}</USER_REQUEST>`,
				created_at: at(second),
			});
		const conversation = await read(
			new AntigravityTranscript(CONTEXT),
			transcript([
				said(0, 1, 'wait twice'),
				call(1, 1),
				ran(2, 'DONE', 5, 14),
				said(3, 7, 'and say so'),
				call(4, 14),
				ran(5, 'CANCELED', 20, 25),
				said(6, 30, 'something else'),
			]),
		);
		const [stopped, next] = turnsOf(conversation.entries);
		expect(stopped).toMatchObject({ durationMs: 24_000, ending: 'interrupted' });
		expect(stopped?.items).toMatchObject([
			{ kind: 'tool', status: 'succeeded' },
			{ kind: 'user-message', text: { text: 'and say so' }, via: 'queued' },
			{ kind: 'tool', status: 'interrupted' },
		]);
		expect(next?.prompt).toMatchObject({ text: { text: 'something else' } });
	});

	const asks = (step: number, content: string): object =>
		record(step, 'USER_INPUT', { content: `<USER_REQUEST>${content}</USER_REQUEST>` });
	const says = (step: number, content: string): object =>
		record(step, 'PLANNER_RESPONSE', { content });
	/** What the person asked in each turn, and what stands between two, with the turns under it. */
	const outline = ({ entries }: AgentConversation): unknown[] => {
		const asked = (turns: readonly ConversationTurn[]): (string | null)[] =>
			turns.map(({ prompt }) => text(prompt?.text));
		return entries.map((entry) =>
			entry.kind === 'turn' ? asked([entry]) : [entry.separator, entry.origin, asked(entry.turns)],
		);
	};

	it('shows a fork with what came before it, whose place stays through a way back past it', async () => {
		const file = (blob: Blob): LiveRecordFile => ({
			read: async (start, end) => new Uint8Array(await blob.slice(start, end).arrayBuffer()),
			readPart: () => Promise.resolve(null),
		});
		const before = [asks(0, 'one'), says(1, 'é'), asks(2, 'two'), says(3, 'b')];
		const origin = transcript([...before, asks(4, 'only in the original')]);
		const own = transcript([asks(4, 'three'), says(5, 'c'), asks(2, 'again'), says(3, 'd')]);
		const forked = new ForkedRecordFile([
			{ bytes: transcript(before).size, conversationId: 'origin', file: file(origin) },
		]);
		forked.goOn(file(own));
		const { signal } = new AbortController();
		const size = forked.before + own.size;
		const starts = Array.from({ length: Math.ceil(size / 50) }, (_, index) => index * 50);
		const pieces = await Promise.all(
			starts.map((start) => forked.read(start, Math.min(size, start + 50), signal)),
		);
		const conversation = await read(new AntigravityTranscript(CONTEXT), new Blob(pieces));
		expect(outline(conversation)).toEqual([
			['one'],
			['fork', 'origin', []],
			['rewind', null, ['two', 'three']],
			['again'],
		]);
	});

	it('takes back at once what follows the end it is told, as the next message does by itself', async () => {
		const before = [asks(0, 'one'), says(1, 'a'), asks(2, 'two'), says(3, 'b')];
		const { size } = transcript(before);
		const whole = transcript([...before, asks(2, 'again'), says(3, 'c')]);
		const reader = new AntigravityTranscript(CONTEXT);
		await read(reader, transcript(before));
		// What it was told of a record that has grown since is past.
		reader.endAt({ size: size - 1, step: 1 });
		expect(outline(reader.finish())).toEqual([['one'], ['two']]);
		reader.endAt({ size, step: 1 });
		expect(outline(reader.finish())).toEqual([['one'], ['rewind', null, ['two']]]);
		expect(reader.finish().lastStep).toBe(1);
		await readJsonlLines(whole, (line) => reader.read(line), { from: size });
		const told = reader.finish();
		const untold = await read(new AntigravityTranscript(CONTEXT), whole);
		expect(outline(told)).toEqual([['one'], ['rewind', null, ['two']], ['again']]);
		expect(told.entries.map(({ id }) => id)).toEqual(untold.entries.map(({ id }) => id));
	});

	it('reads the steps agy says it goes through, with how each stands', async () => {
		const steps = [
			{ status: 'done', title: 'read it' },
			{ status: 'failed', title: 'move it' },
			{ status: 'skipped', title: 'name it' },
			{ status: 'in_progress', title: 'write it' },
			{ status: 'pending', title: 'test it' },
		];
		const conversation = await read(
			new AntigravityTranscript(CONTEXT),
			transcript([
				record(0, 'USER_INPUT', { content: '<USER_REQUEST>\nfix it\n</USER_REQUEST>' }),
				record(1, 'PLANNER_RESPONSE', { tool_calls: [{ args: { steps }, name: 'update_steps' }] }),
			]),
		);
		const [step] = stepsOf(turnsOf(conversation.entries)[0]);
		expect(step?.plan).toEqual([
			{ status: 'completed', text: 'read it' },
			{ status: 'failed', text: 'move it' },
			{ status: 'skipped', text: 'name it' },
			{ status: 'in-progress', text: 'write it' },
			{ status: 'pending', text: 'test it' },
		]);
	});

	it('shows what a call changes in a file, in each of its places and with the lines around it', async () => {
		const lines = (...words: string[]): string => words.map((word) => `${word}\n`).join('');
		const conversation = await read(
			new AntigravityTranscript(CONTEXT),
			transcript([
				record(0, 'USER_INPUT', { content: '<USER_REQUEST>\nfix it\n</USER_REQUEST>' }),
				record(1, 'PLANNER_RESPONSE', {
					tool_calls: [
						{
							args: {
								Edits: [
									{
										Replacement: lines('a', 'b', 'c', 'd', 'E', 'f', 'g', 'h', 'i', 'j'),
										Target: lines('a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'k', 'j'),
									},
									{ Replacement: '', Target: lines('gone') },
								],
								Path: 'C:/work/a.txt',
							},
							name: 'edit_file',
						},
						{
							args: { Append: true, Content: lines('one', 'two'), Path: 'C:/work/a.txt' },
							name: 'write_file',
						},
						// Only the line break after it is new.
						{
							args: { Path: 'C:/work/a.txt', Replacement: 'x\n', Target: 'x' },
							name: 'edit_file',
						},
					],
				}),
			]),
		);
		const changes = stepsOf(turnsOf(conversation.entries)[0]).flatMap((step) => step.changes);
		expect(
			changes.map(({ added, change, diff, removed }) => [change, added, removed, text(diff)]),
		).toEqual([
			[
				'edited',
				1,
				3,
				'@@ -0,10 +0,9 @@\n b\n c\n d\n-e\n+E\n f\n g\n h\n i\n-k\n j\n@@ -0,1 +0,0 @@\n-gone',
			],
			['edited', 2, 0, '@@ -0,0 +0,2 @@\n+one\n+two'],
			['edited', 2, 1, '@@ -0,1 +0,2 @@\n-x\n+x\n+'],
		]);
	});

	it('asks for a review of a document as its last change left it, and of no text it no longer holds', async () => {
		const path = 'C:\\Users\\me\\.gemini\\antigravity-cli\\brain\\c1\\a.md';
		const call = (name: string, args: object): object => ({ args: { ...args, Path: path }, name });
		const done = (step: number): object => record(step, 'GENERIC', { content: 'Done.' });
		const plansOf = async (calls: readonly object[]) => {
			const conversation = await read(
				new AntigravityTranscript(CONTEXT),
				transcript([
					record(0, 'USER_INPUT', { content: '<USER_REQUEST>\nplan it\n</USER_REQUEST>' }),
					record(1, 'PLANNER_RESPONSE', { tool_calls: calls }),
					...calls.map((_, index) => done(index + 2)),
				]),
			);
			return turnsOf(conversation.entries).flatMap(({ items }) =>
				items.map((item) => (item.kind === 'plan' ? [text(item.text), item.review] : item.kind)),
			);
		};
		const wrote = call('write_file', { Content: 'to do: a, a\nend' });
		const edited = call('edit_file', {
			Edits: [
				{ Replacement: 'over', Target: 'end' },
				{ Replacement: 'do', Target: 'a' },
			],
		});
		expect(await plansOf([wrote, edited])).toEqual(['tool', ['to do: do, do\nover', 'awaiting']]);
		const added = call('write_file', { Append: true, Content: 'more' });
		expect(await plansOf([added, added])).toEqual(['tool', ['more\nmore', 'awaiting']]);
		const unknown = call('edit_file', { Replacement: 'b', Target: 'not there' });
		expect(await plansOf([wrote, unknown, added])).toEqual(['tool', 'tool', 'tool']);
	});

	it('knows the files agy wrote for the person to review, and what they decided on each', async () => {
		const folder = 'C:\\Users\\me\\.gemini\\antigravity-cli\\brain\\c1';
		// The Agent may leave out what it says of a file, which agy asks about all the same.
		const wrote = (name: string, content: string, feedback?: boolean): object => ({
			args: {
				...(feedback === undefined ? {} : { ArtifactMetadata: { RequestFeedback: feedback } }),
				Content: content,
				Path: `${folder}\\${name}`,
			},
			name: 'write_file',
		});
		const said = (step: number, words: string): object =>
			record(step, 'USER_INPUT', { content: `<USER_REQUEST>\n${words}\n</USER_REQUEST>` });
		const done = (step: number): object => record(step, 'GENERIC', { content: 'Created file.' });
		const conversation = await read(
			new AntigravityTranscript(CONTEXT),
			transcript([
				said(0, 'plan both'),
				record(1, 'PLANNER_RESPONSE', {
					tool_calls: [wrote('a.md', 'first a', true), wrote('b.md', 'b')],
				}),
				done(2),
				done(3),
				// Of what one turn wrote again, the person is asked about the last alone.
				record(4, 'PLANNER_RESPONSE', { tool_calls: [wrote('a.md', 'to rename x', true)] }),
				done(5),
				said(6, '[Approved] b.md\n[Rejected] a.md\n'),
				record(7, 'PLANNER_RESPONSE', { content: 'What should change?' }),
				said(8, 'name it y'),
				record(9, 'PLANNER_RESPONSE', {
					tool_calls: [
						{
							args: {
								Path: `${folder}\\a.md`,
								Replacement: 'y',
								Target: 'x',
							},
							name: 'edit_file',
						},
					],
				}),
				done(10),
				// A message that decides nothing passes over what waits.
				said(11, 'later'),
				record(12, 'PLANNER_RESPONSE', {
					tool_calls: [
						wrote('a.md', 'anew'),
						wrote('done.md', 'what I did', false),
						wrote('scratch\\try.md', 'its own'),
					],
				}),
				done(13),
				done(14),
				done(15),
			]),
		);
		const turns = turnsOf(conversation.entries);
		expect(turns.map(({ prompt }) => text(prompt?.text))).toEqual([
			'plan both',
			null,
			'name it y',
			'later',
		]);
		const plans = turns.flatMap(({ items }) =>
			items.flatMap((item) =>
				item.kind === 'plan' ? [[item.name, text(item.text), item.review]] : [],
			),
		);
		expect(plans).toEqual([
			['b.md', 'b', 'approved'],
			['a.md', 'to rename x', 'rejected'],
			['a.md', 'to rename y', 'superseded'],
			['a.md', 'anew', 'awaiting'],
			['done.md', 'what I did', null],
		]);
		expect(turns[1]?.items).toMatchObject([
			{ kind: 'request', request: { name: 'b.md', option: { kind: 'allow-once' } } },
			{ kind: 'request', request: { name: 'a.md', option: { kind: 'reject' } } },
			{ kind: 'assistant-message' },
		]);
	});

	it('says that agy goes on for a goal not reached yet, and marks the command that set the goal', async () => {
		const conversation = await read(
			new AntigravityTranscript(CONTEXT),
			transcript([
				record(0, 'USER_INPUT', {
					content:
						'<USER_REQUEST>\n/goal all tests pass\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nItems:\n\n/goal is a [Slash Command]:\nRun for long.\n</ADDITIONAL_METADATA>',
				}),
				record(1, 'PLANNER_RESPONSE', { content: 'One still fails.' }),
				record(2, 'SYSTEM_MESSAGE', {
					content:
						"Not sent by the user.\n\n<SYSTEM_MESSAGE>\nStop hook blocked termination: You are still working toward the user's goal. Do not stop.\n\nContinuation: #1\n</SYSTEM_MESSAGE>",
					source: 'SYSTEM',
				}),
				record(3, 'PLANNER_RESPONSE', { content: 'All pass now.\n\n<!-- GOAL_COMPLETE -->' }),
				record(4, 'SYSTEM_MESSAGE', {
					content:
						'<SYSTEM_MESSAGE>\nStop hook blocked termination: run the linter first\n</SYSTEM_MESSAGE>',
					source: 'SYSTEM',
				}),
			]),
		);
		const turns = turnsOf(conversation.entries);
		expect(turns[0]?.prompt).toMatchObject({ via: 'command' });
		expect(text(turns[0]?.prompt?.text)).toBe('/goal all tests pass');
		const notices = turns.flatMap(({ items }) => items.filter(({ kind }) => kind === 'notice'));
		expect(notices).toMatchObject([
			{ goal: 'unfinished', topic: 'goal' },
			{ goal: null, topic: 'hook' },
		]);
		const answers = turns.flatMap(({ items }) =>
			items.flatMap((item) => (item.kind === 'assistant-message' ? [text(item.text)] : [])),
		);
		expect(answers).toEqual(['One still fails.', 'All pass now.']);
	});

	it('shows a request agy took in Plan mode as the person wrote it, in its turn and the title', async () => {
		const conversation = await read(
			new AntigravityTranscript(CONTEXT),
			transcript([
				record(0, 'USER_INPUT', {
					content:
						'<USER_REQUEST>\n/plan Draft the notes\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\n<PLAN>\nPlanning.\n</PLAN>\n</ADDITIONAL_METADATA>',
				}),
				record(1, 'PLANNER_RESPONSE', { content: 'Done.' }),
				// Typed with the command, and nothing says agy took it in Plan mode.
				record(2, 'USER_INPUT', { content: '<USER_REQUEST>/plan later</USER_REQUEST>' }),
				record(3, 'PLANNER_RESPONSE', { content: 'Done.' }),
			]),
		);
		expect(turnsOf(conversation.entries).map(({ prompt }) => text(prompt?.text))).toEqual([
			'Draft the notes',
			'/plan later',
		]);
		expect(conversation.title).toBe('Draft the notes');
	});

	it('reads an image from the conversation’s folder by the path its machine takes, never naming it by that path', async () => {
		const folder = 'C:/Users/me/.gemini/antigravity-cli/brain/c1';
		const conversation = await read(
			new AntigravityTranscript(CONTEXT),
			transcript([
				record(0, 'USER_INPUT', {
					content: `<USER_REQUEST>what is this</USER_REQUEST>\n<ADDITIONAL_METADATA>\n- ${folder}/.user_uploaded/uploaded_media_1.png\n</ADDITIONAL_METADATA>`,
					media: [
						{ mime_type: 'image/png', uri: `${folder}/.user_uploaded/uploaded_media_1.png` },
						{ mime_type: 'image/png', uri: 'file:///C:/Pictures/cat.png' },
					],
				}),
				record(1, 'PLANNER_RESPONSE', {
					tool_calls: [{ args: { Url: 'http://localhost' }, name: 'browser_screenshot' }],
				}),
				record(2, 'GENERIC', {
					content: 'Saved.',
					media: [
						{
							mime_type: 'image/jpeg',
							uri: 'file:///home/me/.gemini/antigravity-cli/brain/c1/shot%201.jpg',
						},
					],
				}),
			]),
		);
		const [turn] = turnsOf(conversation.entries);
		const images = [...(turn?.prompt?.images ?? []), ...(stepsOf(turn)[0]?.images ?? [])];
		expect(
			images.map((image) =>
				image.kind === 'file' ? image : contentTokenPart(image.reference.token),
			),
		).toEqual([
			{
				mediaType: 'image/png',
				path: 'C:\\Users\\me\\.gemini\\antigravity-cli\\brain\\c1\\.user_uploaded\\uploaded_media_1.png',
			},
			{ kind: 'file', path: 'C:/Pictures/cat.png' },
			{ mediaType: 'image/jpeg', path: '/home/me/.gemini/antigravity-cli/brain/c1/shot 1.jpg' },
		]);
		expect(text(turn?.prompt?.text)).toBe('what is this');
	});

	it('shows a message handed on by who sent it, never as the person’s or with its header', async () => {
		const child = '11111111-2222-4333-8444-555555555555';
		const task = '99999999-8888-4777-8666-555555555555/task-1';
		const timer = '99999999-8888-4777-8666-555555555555/task-2';
		const handedOn = (step: number, sender: string, content: string): object =>
			record(step, 'SYSTEM_MESSAGE', {
				content: `A message arrived.\n<SYSTEM_MESSAGE>\n[Message] timestamp=2026-01-01T00:00:05Z sender=${sender} priority=MESSAGE_PRIORITY_HIGH content=${content}\n</SYSTEM_MESSAGE>`,
			});
		const conversation = await read(
			new AntigravityTranscript(CONTEXT),
			transcript([
				record(0, 'USER_INPUT', { content: '<USER_REQUEST>review it</USER_REQUEST>' }),
				record(1, 'PLANNER_RESPONSE', {
					tool_calls: [
						{ args: { Prompt: 'review a.ts', Role: 'reviewer' }, name: 'invoke_subagent' },
						{
							args: { CommandLine: 'npm test', toolSummary: 'Run the tests' },
							name: 'run_command',
						},
						{ args: { DurationSeconds: 60, Prompt: 'Look again.' }, name: 'schedule' },
					],
				}),
				record(2, 'GENERIC', {
					content: `Created the following subagent:\n{\n  "conversationId":  "${child}",\n}`,
				}),
				record(3, 'GENERIC', { content: `Running as ${task}.`, status: 'RUNNING' }),
				record(4, 'GENERIC', { content: `Set as ${timer}.`, status: 'RUNNING' }),
				record(5, 'PLANNER_RESPONSE', { content: 'Waiting.' }),
				handedOn(6, child, 'Looks good.\nNo issues.'),
				record(7, 'PLANNER_RESPONSE', { content: 'Reviewed.' }),
				handedOn(
					8,
					'system',
					`Subagent ${child} has gone idle. This was the subagent's most recent response: Done.`,
				),
				record(9, 'PLANNER_RESPONSE', { content: 'Noted.' }),
				handedOn(10, task, `Task id "${task}" finished with result:\nCommand exited with code 1.`),
				record(11, 'PLANNER_RESPONSE', { content: 'Tests fail.' }),
				handedOn(12, timer, 'Look again.'),
				record(13, 'PLANNER_RESPONSE', { content: 'Looked.' }),
				handedOn(14, 'somebody', 'hello'),
			]),
		);
		const turns = turnsOf(conversation.entries);
		const [card] = stepsOf(turns[0]);
		expect(conversation.parent).toBeNull();
		expect(card?.subagent?.conversation).toEqual({ id: child });
		const notices = turns.flatMap(({ items }) => items.filter((item) => item.kind === 'notice'));
		expect(notices.map(({ topic }) => topic)).toEqual(['message', 'message', 'task', 'schedule']);
		// A task's notice names it by the words of the step that started it.
		expect(notices[2]?.task?.command).toEqual({
			commandLine: 'npm test',
			description: 'Run the tests',
		});
		expect(text(notices[0]?.task?.result)).toBe('Looks good.\nNo issues.');
		expect(text(card?.subagent?.result)).toBe('Done.');
		expect(card?.subagent?.state).toBe('idle');
		expect(notices[2]?.task?.state).toBe('failed');
		expect(text(notices[3]?.text)).toBe('Look again.');
		expect(turns.slice(1).map(({ prompt }) => prompt)).toEqual([null, null, null, null, null]);
		expect(turns.at(-1)?.unrecognized.map(({ typeName }) => typeName)).toEqual(['SYSTEM_MESSAGE']);
		expect(JSON.stringify(conversation)).not.toContain('[Message]');
	});

	it('takes what a subagent does from the Agent’s list of them and from what it is sent', async () => {
		const [idle, busy, broken] = ['1', '2', '3'].map(
			(digit) => `${digit.repeat(8)}-2222-4333-8444-555555555555`,
		);
		const list = JSON.stringify([
			{ conversationId: idle, state: 'idle' },
			{ conversationId: busy, state: 'running', stateDetail: 'run_command: "state":"idle"' },
			{ conversationId: broken, state: 'errored', stateDetail: 'Out of quota.' },
		]);
		const started = [idle, busy, broken].map((id, index) =>
			record(2 + index, 'GENERIC', { content: `Created:\n{\n  "conversationId": "${id}",\n}` }),
		);
		const listed = [
			record(0, 'USER_INPUT', { content: '<USER_REQUEST>check</USER_REQUEST>' }),
			record(1, 'PLANNER_RESPONSE', {
				tool_calls: ['one', 'two', 'three'].map((Role) => ({
					args: { Prompt: 'look', Role },
					name: 'invoke_subagent',
				})),
			}),
			...started,
			record(5, 'PLANNER_RESPONSE', {
				tool_calls: [{ args: { Action: '"list"' }, name: 'manage_subagents' }],
			}),
			record(6, 'GENERIC', { content: `You have 3 active subagent(s):\n${list}` }),
			record(7, 'PLANNER_RESPONSE', { content: 'Checked.' }),
		];
		const statesOf = ({ entries }: AgentConversation): unknown[] =>
			stepsOf(turnsOf(entries)[0]).map(({ subagent }) => subagent?.state);
		const after = await read(new AntigravityTranscript(CONTEXT), transcript(listed));
		// The turn is over, and nothing says what became of the one last seen running.
		expect(statesOf(after)).toEqual(['idle', 'unknown', 'failed']);
		expect(stepsOf(turnsOf(after.entries)[0])[2]?.failure?.text).toBe('Out of quota.');

		const other = '99999999-2222-4333-8444-555555555555';
		const acted = await read(
			new AntigravityTranscript(CONTEXT),
			transcript([
				...listed.slice(0, -1),
				record(7, 'PLANNER_RESPONSE', {
					tool_calls: [
						{ args: { Message: 'More.', Recipient: idle }, name: 'send_message' },
						{ args: { Message: 'Hello.', Recipient: other }, name: 'send_message' },
						{
							args: { Action: 'kill', ConversationIds: JSON.stringify([busy]) },
							name: 'manage_subagents',
						},
					],
				}),
				record(8, 'GENERIC', { content: 'Message sent.' }),
				record(9, 'GENERIC', { content: 'Message sent.' }),
				record(10, 'GENERIC', { content: 'Successfully killed 1 subagent(s).' }),
			]),
		);
		expect(statesOf(acted).slice(0, 3)).toEqual(['running', 'stopped', 'failed']);
		// An Agent the person has no card for is not named by its conversation's id.
		expect(
			stepsOf(turnsOf(acted.entries)[0])
				.slice(3)
				.map(({ target }) => target),
		).toEqual([
			{ id: idle, kind: 'subagent', name: 'one' },
			{ id: null, kind: 'subagent', name: null },
			{ id: busy, kind: 'subagent', name: 'two' },
		]);
	});

	it('leaves a subagent at work on its next task when it hears only then that the last one ended', async () => {
		const child = '11111111-2222-4333-8444-555555555555';
		const at = (second: number): string => `2026-01-01T00:00:${String(second)}Z`;
		const idle = (step: number, heard: number, sent: number): object =>
			record(step, 'SYSTEM_MESSAGE', {
				content: `<SYSTEM_MESSAGE>\n[Message] timestamp=${at(sent)} sender=system priority=HIGH content=Subagent ${child} has gone idle.\n</SYSTEM_MESSAGE>`,
				created_at: at(heard),
				source: 'SYSTEM',
			});
		const told = [
			record(0, 'USER_INPUT', { content: '<USER_REQUEST>go</USER_REQUEST>' }),
			record(1, 'PLANNER_RESPONSE', {
				tool_calls: [{ args: { Prompt: 'look', Role: 'one' }, name: 'invoke_subagent' }],
			}),
			record(2, 'GENERIC', {
				content: `Created:\n{\n  "conversationId": "${child}",\n}`,
				created_at: at(10),
			}),
			record(3, 'PLANNER_RESPONSE', {
				created_at: at(20),
				tool_calls: [{ args: { Message: 'More.', Recipient: child }, name: 'send_message' }],
			}),
			record(4, 'GENERIC', { content: 'Message sent.', created_at: at(30) }),
			idle(5, 31, 25),
		];
		const cardOf = async (records: readonly object[]): Promise<unknown> => {
			const conversation = await read(new AntigravityTranscript(CONTEXT), transcript(records));
			const card = stepsOf(turnsOf(conversation.entries)[0])[0];
			return [card?.subagent?.state, card?.durationMs];
		};

		expect(await cardOf(told)).toEqual(['running', null]);
		expect(await cardOf([...told, idle(6, 49, 42)])).toEqual(['idle', 12_000]);
	});

	it('keeps in the background only what no record says ended', async () => {
		const own = '99999999-8888-4777-8666-555555555555';
		const child = '11111111-2222-4333-8444-555555555555';
		const background = (step: number, task: number): object =>
			record(step, 'GENERIC', {
				content: `Tool is running as a background task with task id: ${own}/task-${String(task)}`,
				status: 'RUNNING',
			});
		const handedOn = (step: number, sender: string, content: string): object =>
			record(step, 'SYSTEM_MESSAGE', {
				content: `<SYSTEM_MESSAGE>\n[Message] timestamp=2026-01-01T00:00:05Z sender=${sender} priority=MESSAGE_PRIORITY_HIGH content=${content}\n</SYSTEM_MESSAGE>`,
			});
		const manage = (Action: string, task?: number): object => ({
			args: { Action, ...(task === undefined ? {} : { TaskId: `${own}/task-${String(task)}` }) },
			name: 'manage_task',
		});
		const started = [
			record(0, 'USER_INPUT', { content: '<USER_REQUEST>watch it</USER_REQUEST>' }),
			record(1, 'PLANNER_RESPONSE', {
				tool_calls: [
					...['cd app\nserve', 'lint', 'test', 'build'].map((CommandLine) => ({
						args: { CommandLine },
						name: 'run_command',
					})),
					{ args: { DurationSeconds: 60, Prompt: 'a', TimerCondition: 'any' }, name: 'schedule' },
					{ args: { DurationSeconds: 60, Prompt: 'b', TimerCondition: 'never' }, name: 'schedule' },
					{ args: { Prompt: 'review', Role: 'reviewer' }, name: 'invoke_subagent' },
				],
			}),
			...[2, 3, 4, 5, 6, 7].map((step) => background(step, step - 1)),
			record(8, 'GENERIC', { content: `Created:\n{\n  "conversationId": "${child}",\n}` }),
			record(9, 'PLANNER_RESPONSE', { content: 'Waiting.' }),
		];
		const ended = [
			handedOn(10, `${own}/task-2`, `Task id "${own}/task-2" finished with result:\nok`),
			record(11, 'PLANNER_RESPONSE', { tool_calls: [manage('kill', 3), manage('list')] }),
			record(12, 'GENERIC', { content: `Task "${own}/task-3" cancelled.` }),
			record(13, 'GENERIC', {
				content: `You have 2 background task(s) currently running:\n${JSON.stringify([{ taskId: `${own}/task-1` }, { taskId: `${own}/task-6` }])}`,
			}),
			record(14, 'PLANNER_RESPONSE', { content: 'Still serving.' }),
		];
		const left = async (records: readonly object[]): Promise<unknown[]> => {
			const conversation = await read(new AntigravityTranscript(CONTEXT), transcript(records));
			return conversation.background.map(({ kind, state, title }) => [kind, title, state]);
		};
		expect(await left(started)).toEqual([
			['command', 'cd app\nserve', 'running'],
			['command', 'lint', 'running'],
			['command', 'test', 'running'],
			['command', 'build', 'running'],
			['schedule', 'a', 'waiting'],
			['schedule', 'b', 'waiting'],
			// Its turn over, the conversation no longer tells whether it works.
			['subagent', 'reviewer', 'unknown'],
		]);
		// The report cut the timer short that any message ends.
		expect(await left([...started, ...ended])).toEqual([
			['command', 'cd app\nserve', 'running'],
			['schedule', 'b', 'waiting'],
			['subagent', 'reviewer', 'unknown'],
		]);
		const restarted = record(15, 'SYSTEM_MESSAGE', {
			content:
				'[Notice] All your subagents and background tasks have been stopped due to server restart.',
		});
		expect(await left([...started, ...ended, restarted])).toEqual([]);
	});

	it('opens a subagent’s conversation with the task the main agent handed it', async () => {
		const main = '99999999-8888-4777-8666-555555555555';
		const fromMain = (step: number, content: string): object =>
			record(step, 'SYSTEM_MESSAGE', {
				content: `<SYSTEM_MESSAGE>\n[Message] timestamp=2026-01-01T00:00:05Z sender=${main} priority=MESSAGE_PRIORITY_HIGH content=${content}\n</SYSTEM_MESSAGE>`,
			});
		const conversation = await read(
			new AntigravityTranscript(CONTEXT),
			transcript([
				fromMain(0, 'Review a.ts.'),
				record(1, 'PLANNER_RESPONSE', { content: 'Reviewing.' }),
				fromMain(2, 'Also b.ts.'),
				record(3, 'PLANNER_RESPONSE', { content: 'Both fine.' }),
			]),
		);
		const turns = turnsOf(conversation.entries);
		expect(conversation.parent).toEqual({ id: main });
		expect(turns.map(({ prompt }) => text(prompt?.text))).toEqual(['Review a.ts.', null]);
		const notices = turns.flatMap(({ items }) => items.filter((item) => item.kind === 'notice'));
		expect(notices.map(({ task, topic }) => [topic, task?.target?.kind])).toEqual([
			['message', 'main'],
		]);
	});
});
