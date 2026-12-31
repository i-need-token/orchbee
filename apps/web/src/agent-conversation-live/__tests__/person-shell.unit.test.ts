import { describe, expect, it } from 'vitest';

import type { AgentConversation } from '../../agent-conversation-model';
import type {
	LiveConversationActivity,
	LiveKeptCommand,
} from '../agent-conversation-live-contract';
import type { LiveInterfaceMain, LiveInterfaceShell } from '../live-interface-contract';
import { LiveTerminal } from '../LiveTerminal';
import { record } from './live-record-harness';
import { CONFIRMED, inputBox } from './live-screen-harness';
import { outgoing, session, waits } from './live-terminal-harness';

/** A command on the Agent's screen, with what it printed once it ended. */
function onScreen(
	command: string,
	state: LiveInterfaceShell['state'],
	output = '',
): LiveInterfaceShell {
	return { command, hidden: 0, output, state };
}

/** The commands the conversation shows, in order, each with whether it runs or what it printed. */
function commandsIn(conversation: AgentConversation): string[] {
	return conversation.entries.flatMap((entry) => {
		const prompt = entry.kind === 'turn' ? entry.prompt : null;
		if (prompt?.via !== 'shell' || prompt.text.kind !== 'inline') return [];
		const { output, running, sending, text } = prompt;
		if (sending !== null) return [`${text.text} (sending)`];
		if (running) return [`${text.text} (running)`];
		return [output?.kind === 'inline' ? `${text.text}: ${output.text}` : text.text];
	});
}

/** The conversation of an Agent that takes commands for the person's own shell, as one part of it. */
function opened({
	activity = 'idle',
	kept = [],
	recorded = record(['earlier']),
}: {
	readonly activity?: LiveConversationActivity;
	readonly kept?: readonly LiveKeptCommand[];
	readonly recorded?: AgentConversation;
} = {}) {
	const { answer, asked, back, driver } = session();
	const nothing = (): void => undefined;
	let keeps: readonly LiveKeptCommand[] = [];
	const terminal = new LiveTerminal(driver, recorded, activity, nothing, {
		keeps: (commands) => {
			keeps = commands;
		},
		kept,
		pages: { commandRefused: nothing, commandSent: nothing },
		runs: true,
	});
	return {
		answer,
		asked,
		back,
		/** Closes the conversation, and what the window keeps of it. */
		close: () => {
			terminal.dispose();
			return keeps;
		},
		commands: (conversation = recorded) => commandsIn(terminal.placed(conversation)),
		/** Has the Agent take `text`, sent as the person does with the button or the key it has then. */
		send: async (text: string) => {
			const sending = terminal.send(outgoing(text, activity === 'idle' ? null : 'after-turn'));
			await answer(CONFIRMED);
			await sending;
		},
		shows: (about: Partial<LiveInterfaceMain>) => terminal.read(inputBox(about)),
		terminal,
	};
}

describe('a command for the person’s own shell', () => {
	it('shows while it runs and with what it printed, and no message of the record stands for it', async () => {
		const { commands, send, shows, terminal } = opened();
		await send('!git status');
		shows({ shells: [onScreen('git status', 'running')] });
		expect(commands()).toEqual(['git status (running)']);
		shows({ shells: [onScreen('git status', 'ended', 'clean')] });
		expect(commands()).toEqual(['git status: clean']);
		const goesOn = record(['earlier', 'git status']);
		terminal.recorded(goesOn);
		expect(commands(goesOn)).toEqual(['git status: clean']);
	});

	it('shows from another window while it runs, and not once it is over and done with', () => {
		const { commands, shows } = opened();
		const over = onScreen('ls', 'ended', 'a.txt');
		shows({ shells: [over] });
		expect(commands()).toEqual([]);
		shows({ shells: [over, onScreen('sleep 9', 'running')] });
		expect(commands()).toEqual(['sleep 9 (running)']);
		shows({ shells: [over, onScreen('sleep 9', 'ended', '')] });
		expect(commands()).toEqual(['sleep 9: ']);
	});

	it('is told from one of the same words, also as they scroll out of sight and back', async () => {
		const { commands, send, shows } = opened();
		const first = onScreen('date', 'ended', 'Monday');
		const second = onScreen('date', 'ended', 'Tuesday');
		await send('!date');
		shows({ shells: [first] });
		await send('!date');
		shows({ shells: [first] });
		expect(commands()).toEqual(['date: Monday', 'date']);
		shows({ shells: [first, second] });
		shows({ shells: [second] });
		shows({ shells: [first, second] });
		expect(commands()).toEqual(['date: Monday', 'date: Tuesday']);
	});

	it('waits for the turn in the queue, and never comes back with a message to run', async () => {
		const { answer, back, send, shows, terminal } = opened({ activity: 'working' });
		await send('!npm test');
		await send(' !Important: read the notes.');
		shows({ busy: true, queued: [waits('npm test'), waits('!Important: read the notes.')] });
		expect(terminal.queued().map(({ canSendNow, text }) => [text, canSendNow])).toEqual([
			['!npm test', false],
			[' !Important: read the notes.', true],
		]);
		const stopping = terminal.stop();
		// The Agent joins all that waited into one command.
		await answer(CONFIRMED, ['!npm test\n !Important: read the notes.']);
		await stopping;
		expect(back()).toEqual([' !Important: read the notes.\n\n!npm test']);
	});

	it('stays without a word of its output where the Agent exits, but comes back where it still waited', async () => {
		const { back, commands, send, shows, terminal } = opened({ activity: 'awaiting-command' });
		await send('!make');
		await send('!make test');
		shows({
			busy: true,
			queued: [waits('make test')],
			shells: [onScreen('make', 'awaited')],
		});
		terminal.read({ kind: 'none' });
		terminal.setActivity('ended');
		expect(back()).toEqual(['!make test']);
		expect(commands()).toEqual(['make']);
	});

	it('is there again once the conversation shows again, with what it printed meanwhile', async () => {
		const before = opened();
		await before.send('!ls');
		before.shows({ shells: [onScreen('ls', 'ended', 'a.txt')] });
		await before.send('!make');
		before.shows({ shells: [onScreen('ls', 'ended', 'a.txt'), onScreen('make', 'running')] });
		const kept = before.close();
		expect(before.commands()).toEqual(['ls: a.txt', 'make (running)']);

		const again = opened({ kept });
		expect(again.commands()).toEqual(['ls: a.txt', 'make (running)']);
		again.shows({ shells: [onScreen('make', 'ended', 'built')] });
		expect(again.commands()).toEqual(['ls: a.txt', 'make: built']);
	});

	it('shows once as the first thing sent, whichever of the screen and the start tells of it first', () => {
		const first = { answer: null, error: null, sentAt: 5, text: '!ls' };
		const ended = [onScreen('ls', 'ended', 'a.txt')];
		const running = [onScreen('ls', 'running')];
		for (const seen of [[], [running], [ended], [running, ended]]) {
			const { commands, shows, terminal } = opened({ recorded: record([]) });
			for (const shells of seen) shows({ shells });
			terminal.showFirst([first]);
			shows({ shells: ended });
			expect(commands()).toEqual(['ls: a.txt']);
			expect(terminal.placed(record([])).entries).toMatchObject([{ startedAt: 5 }]);
		}
	});
});
