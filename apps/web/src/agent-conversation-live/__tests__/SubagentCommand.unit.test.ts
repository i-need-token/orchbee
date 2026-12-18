import { describe, expect, it } from 'vitest';

import type {
	AgentConversation,
	ConversationSubagentState,
	ConversationToolStep,
} from '../../agent-conversation-model';
import type { LiveInterfaceReading } from '../agent-conversation-live-contract';
import { SubagentCommand } from '../SubagentCommand';
import { ownRecord, subagentRecords } from './subagent-record-harness';

/** A screen on which a subagent of the type `name` asks to make `call`, or none asks. */
function asking(name: string | null, call = 'RunCommand()'): LiveInterfaceReading {
	return {
		kind: 'read',
		surface: {
			busy: true,
			draft: false,
			kind: 'main',
			mode: null,
			model: null,
			models: null,
			subagent: name === null ? null : { call, name, tool: 'RunCommand' },
		},
	};
}

function step(id: string, about: Partial<ConversationToolStep>): ConversationToolStep {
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

function runs(commandLine: string): ConversationToolStep {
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

/** A conversation that started these subagents, each of one type and as it stands now. */
function startedWith(
	subagents: Readonly<Record<string, readonly [type: string, state: ConversationSubagentState]>>,
): AgentConversation {
	return ownRecord(
		null,
		Object.entries(subagents).map(([id, [agentType, state]]) =>
			step(id, {
				action: 'subagent',
				status: 'background',
				subagent: {
					agentType,
					background: true,
					conversation: { id },
					effort: null,
					model: null,
					name: `the ${id}`,
					result: null,
					since: null,
					spawned: null,
					state,
					task: null,
				},
			}),
		),
	);
}

/** What is told of a request, whose subagents' records say what `says` hands them. */
function told() {
	const { followed, reader, says } = subagentRecords(0);
	const tellings: ({ readonly command: string; readonly subagent: string | null } | null)[] = [];
	const command = new SubagentCommand(reader, (next) => tellings.push(next));
	return { command, followed, last: () => tellings.at(-1) ?? null, says };
}

describe('the command a subagent asks to run, where the screen leaves it out', () => {
	it('is the one its own record waits on, for as long as the screen asks', () => {
		const { command, followed, last, says } = told();
		const main = startedWith({
			docs: ['research', 'running'],
			tests: ['self', 'running'],
			types: ['self', 'idle'],
		});
		command.watch(asking(null), main);
		expect(followed.size).toBe(0);

		command.watch(asking('self'), main);
		expect([...followed]).toEqual(['tests']);
		says('tests', ownRecord('unfinished', [{ ...runs('ls'), status: 'succeeded' }, runs('pwd')]));
		expect(last()).toEqual({ command: 'pwd', subagent: 'the tests' });

		// A screen that cannot be read for a moment still asks.
		command.watch({ kind: 'unknown' }, main);
		expect(last()).not.toBeNull();
		command.watch(asking(null), main);
		expect(last()).toBeNull();
		expect(followed.size).toBe(0);
	});

	it('is not told where another one could be meant', () => {
		const { command, followed, last, says } = told();
		const alone = startedWith({ tests: ['self', 'running'] });
		command.watch(asking('self'), alone);
		// Two calls wait, or one of its own subagents may be the one that asks.
		says('tests', ownRecord('unfinished', [runs('pwd'), runs('ls')]));
		expect(last()).toBeNull();
		says(
			'tests',
			ownRecord('unfinished', [
				runs('pwd'),
				...startedWith({ own: ['self', 'running'] }).entries.flatMap((entry) =>
					entry.kind === 'turn' ? entry.items : [],
				),
			]),
		);
		expect(last()).toBeNull();
		says('tests', ownRecord('unfinished', [runs('pwd')]));
		expect(last()?.command).toBe('pwd');

		// Another subagent of the same type starts to work.
		command.watch(
			asking('self'),
			startedWith({ tests: ['self', 'running'], types: ['self', 'starting'] }),
		);
		expect(last()).toBeNull();
		expect(followed.size).toBe(0);
	});
});
