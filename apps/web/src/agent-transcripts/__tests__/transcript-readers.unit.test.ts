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
						{ args: { CommandLine: 'npm test' }, name: 'run_command' },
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
		const [card, run, look] = stepsOf(turns[0]);
		expect(conversation.parent).toBeNull();
		expect(card?.subagent?.conversation).toEqual({ id: child });
		const notices = turns.flatMap(({ items }) => items.filter((item) => item.kind === 'notice'));
		expect(notices.map(({ task: report, topic }) => [topic, report?.stepId ?? null])).toEqual([
			['message', card?.id],
			['message', card?.id],
			['task', run?.id],
			['schedule', look?.id],
		]);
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
					...['serve', 'lint', 'test', 'build'].map((CommandLine) => ({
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
			['command', 'serve', 'running'],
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
			['command', 'serve', 'running'],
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
