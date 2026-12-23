import { describe, expect, it } from 'vitest';

import type {
	AgentConversation,
	ConversationFileChange,
	ConversationSubagentState,
} from '../../agent-conversation-model';
import type { LiveInterfaceReading } from '../live-interface-contract';
import { SubagentCall, type SubagentOwnCall } from '../SubagentCall';
import { inputBox } from './live-screen-harness';
import { ownRecord, runs, step, subagentRecords } from './subagent-record-harness';

/** A screen on which the subagent called `name` asks to make `call` with `tool`, or none asks. */
function asking(
	name: string | null,
	call = 'RunCommand()',
	tool = 'RunCommand',
): LiveInterfaceReading {
	return inputBox({ busy: true, subagent: name === null ? null : { call, name, tool } });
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
	const tellings: (SubagentOwnCall | null)[] = [];
	const call = new SubagentCall(reader, (next) => tellings.push(next));
	return { call, followed, last: () => tellings.at(-1) ?? null, says };
}

/** A call under way that changes the file at `path`, to which it adds `line`. */
function adds(line: string, path: string) {
	const change: ConversationFileChange = {
		added: 1,
		change: 'edited',
		diff: { kind: 'inline', text: `@@ -0,0 +0,1 @@\n+${line}` },
		movedTo: null,
		path,
		removed: 0,
	};
	return { call: step(`${line} ${path}`, { action: 'edit', changes: [change] }), change };
}

describe('what a subagent waits with, where the screen leaves it out', () => {
	it('is the command its own record waits on, for as long as the screen asks', () => {
		const { call, followed, last, says } = told();
		const main = startedWith({
			docs: ['research', 'running'],
			tests: ['self', 'running'],
			types: ['self', 'idle'],
		});
		call.watch(asking(null), main);
		expect(followed.size).toBe(0);

		call.watch(asking('self'), main);
		expect([...followed]).toEqual(['tests']);
		says('tests', ownRecord('unfinished', [{ ...runs('ls'), status: 'succeeded' }, runs('pwd')]));
		expect(last()).toEqual({ command: 'pwd', kind: 'command' });

		// A screen that cannot be read for a moment still asks.
		call.watch({ kind: 'unknown', request: false }, main);
		expect(last()).not.toBeNull();
		call.watch(asking(null), main);
		expect(last()).toBeNull();
		expect(followed.size).toBe(0);
	});

	it('is not told where another one could be meant', () => {
		const { call, followed, last, says } = told();
		const alone = startedWith({ tests: ['self', 'running'] });
		call.watch(asking('self'), alone);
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
		expect(last()).toEqual({ command: 'pwd', kind: 'command' });

		// Another subagent of the same type starts to work.
		call.watch(
			asking('self'),
			startedWith({ tests: ['self', 'running'], types: ['self', 'starting'] }),
		);
		expect(last()).toBeNull();
		expect(followed.size).toBe(0);
	});

	it('is what it would change in the file it names', () => {
		const { call, last, says } = told();
		const main = startedWith({ docs: ['self', 'running'], tests: ['self', 'running'] });
		const notes = adds('more', 'C:/work/notes.txt');
		const other = adds('else', 'C:/work/other.txt');
		call.watch(asking('self: the docs', 'Write: C:\\work\\notes.txt', 'Edit'), main);
		// It waits for others at the same time.
		says('docs', ownRecord('unfinished', [other.call, notes.call, runs('pwd')]));
		expect(last()).toEqual({ change: notes.change, kind: 'change' });

		// Which of two changes to one file it asks about, nothing says.
		says('docs', ownRecord('unfinished', [notes.call, adds('twice', 'notes.txt').call]));
		expect(last()).toBeNull();

		says('docs', ownRecord('unfinished', [notes.call, other.call]));
		call.watch(asking('self: the docs', 'Write: C:\\work\\other.txt', 'Create'), main);
		expect(last()).toEqual({ change: other.change, kind: 'change' });
	});
});
