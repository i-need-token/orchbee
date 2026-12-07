import { websiteDemoMessages, type IntlShape } from '@orchbee/i18n';

import type { DemoTimeline } from '../../demo-timeline';
import {
	demoLineWidth,
	demoTextWidth,
	hardWrapDemoLine,
	span,
	type DemoLine,
	type DemoScreenContent,
	type DemoScreenSize,
} from '../../screen';
import type {
	DemoAgentLabel,
	DemoKey,
	DemoProgram,
	DemoProgramHost,
	DemoProgramStatus,
	DemoRenderContext,
	DemoTerminalInput,
} from '../../terminal';
import { DEMO_SHELL_COMMANDS } from './shell-commands';
import type { DemoShellEnvironment, DemoShellOutput, DemoShellPlace } from './shell-environment';
import type { DemoShellCommand, DemoShellIo } from './shell-io';
import { splitShellWords } from './splitShellWords';

/** Rows kept above the screen; older output scrolls off for good. */
const MAXIMUM_OUTPUT_ROWS = 500;

export interface DemoShellOptions {
	/** Commands the scene adds to the shell's own, such as its project's build tools. */
	readonly commands: ReadonlyMap<string, DemoShellCommand>;
	readonly environment: DemoShellEnvironment;
	/** Whether the shell first says it is a demo and how to see its commands. */
	readonly greet: boolean;
	readonly host: DemoProgramHost;
	readonly place: DemoShellPlace;
	/**
	 * Commands the prompt offers in turn as dim text after what was typed, which Right Arrow or End
	 * takes, as a shell's autosuggestions do; each is offered until it runs.
	 */
	readonly suggestions?: readonly string[] | undefined;
	readonly timeline: DemoTimeline;
}

interface RunningJob {
	readonly command: string;
	readonly timeline: DemoTimeline;
}

function promptLine(place: DemoShellPlace, failed: boolean): DemoLine {
	return [
		span(place.display, { bold: true, foreground: 'cyan' }),
		...(place.repository === null
			? []
			: [span(' '), span(place.repository.branch, { foreground: 'brightBlack' })]),
		span(' ❯ ', { foreground: failed ? 'red' : 'magenta' }),
	];
}

/**
 * A login shell in a demo terminal: a prompt with line editing and history, the commands in
 * {@link DEMO_SHELL_COMMANDS}, commands that keep running until they end or Ctrl-C stops them, and
 * Agent CLIs that take over the terminal until they exit.
 */
export class DemoShell implements DemoProgram {
	readonly #history: string[] = [];
	readonly #options: DemoShellOptions;
	readonly #output: DemoShellOutput[] = [];
	readonly #wrapped = new WeakMap<
		object,
		{ readonly locale: string; readonly rows: readonly DemoLine[]; readonly width: number }
	>();
	#caret = 0;
	#columns = 80;
	#disposed = false;
	#draft: string[] = [];
	#failed = false;
	#historyIndex: number | null = null;
	#input: string[] = [];
	#job: RunningJob | null = null;
	#place: DemoShellPlace;
	#suggestions: readonly string[];

	public constructor(options: DemoShellOptions) {
		this.#options = options;
		this.#place = options.place;
		this.#suggestions = options.suggestions ?? [];
		if (options.greet) {
			this.#output.push((intl) => [
				span(intl.formatMessage(websiteDemoMessages.shellHint), { dim: true }),
			]);
		}
	}

	public get place(): DemoShellPlace {
		return this.#place;
	}

	/** Whether a command runs in the foreground, which a close then ends. */
	public get running(): boolean {
		return this.#job !== null;
	}

	public dispose(): void {
		this.#disposed = true;
		this.#job?.timeline.dispose();
		this.#job = null;
	}

	public input(input: DemoTerminalInput): void {
		if (this.#disposed) return;
		if (this.#job !== null) {
			if (input.kind === 'key' && input.key === 'interrupt') this.#interruptJob();
			return;
		}
		if (input.kind === 'text') {
			const characters = [...input.text];
			this.#input.splice(this.#caret, 0, ...characters);
			this.#caret += characters.length;
			this.#historyIndex = null;
			this.#changed();
			return;
		}
		this.#key(input.key);
	}

	public render(size: DemoScreenSize, context: DemoRenderContext): DemoScreenContent {
		this.#columns = size.columns;
		const lines: DemoLine[] = [];
		for (const entry of this.#output) {
			for (const row of this.#rows(entry, size.columns, context.intl)) lines.push(row);
		}
		let cursor: { column: number; row: number } | null = null;
		if (this.#job === null) {
			const prompt = promptLine(this.#place, this.#failed);
			const before =
				demoLineWidth(prompt) + demoTextWidth(this.#input.slice(0, this.#caret).join(''));
			const columns = Math.max(1, size.columns);
			cursor = { column: before % columns, row: lines.length + Math.floor(before / columns) };
			const ghost = this.#ghost();
			lines.push(
				...hardWrapDemoLine(
					[
						...prompt,
						span(this.#input.join('')),
						...(ghost === null ? [] : [span(ghost, { dim: true })]),
					],
					columns,
				),
			);
		}
		const overflow = Math.max(0, lines.length - size.rows, (cursor?.row ?? 0) - size.rows + 1);
		return {
			cursor: cursor === null ? null : { column: cursor.column, row: cursor.row - overflow },
			lines: overflow === 0 ? lines : lines.slice(overflow),
			title: this.status().title,
		};
	}

	/** Types `command` at the prompt a few characters at a time, then runs it, as a person would. */
	public async type(command: string, millisecondsPerCharacter = 55): Promise<void> {
		for (const character of command) {
			await this.#options.timeline.wait(millisecondsPerCharacter);
			if (this.#job !== null) return;
			this.input({ kind: 'text', text: character });
		}
		await this.#options.timeline.wait(240);
		this.input({ kind: 'key', key: 'enter' });
	}

	/**
	 * Stops the command in the foreground, or drops what was typed at the prompt, as Ctrl-C does; a
	 * bare prompt stays as it is.
	 */
	public interrupt(): void {
		if (this.#job === null && this.#input.length === 0) return;
		this.input({ key: 'interrupt', kind: 'key' });
	}

	/** Runs `command` at once, as if it was typed before anyone looked. */
	public run(command: string): void {
		if (this.#job !== null) return;
		this.#input = [...command];
		this.#caret = this.#input.length;
		this.#submit();
	}

	public status(): DemoProgramStatus {
		return {
			agent: null,
			directory: this.#place.path,
			title: this.#job?.command ?? this.#place.display,
		};
	}

	#changed(): void {
		if (!this.#disposed) this.#options.host.screenChanged();
	}

	#execute(line: string): void {
		const [name, ...args] = splitShellWords(line);
		if (name === undefined) return;
		const command = DEMO_SHELL_COMMANDS.get(name) ?? this.#options.commands.get(name);
		if (command === undefined) {
			this.#print([span(`zsh: command not found: ${name}`)]);
			this.#failed = true;
			return;
		}
		const timeline = this.#options.timeline.scope();
		const io = this.#io(args, timeline);
		const status = command(io);
		if (typeof status === 'number') {
			timeline.dispose();
			this.#failed = status !== 0;
			return;
		}
		const job: RunningJob = { command: line.trim(), timeline };
		this.#job = job;
		this.#options.host.statusChanged();
		void status.then((code) => {
			if (this.#job !== job) return;
			this.#job = null;
			timeline.dispose();
			this.#failed = code !== 0;
			this.#options.host.statusChanged();
			this.#changed();
		});
	}

	#interruptJob(): void {
		const job = this.#job;
		if (job === null) return;
		job.timeline.dispose();
		this.#job = null;
		this.#print([span('^C')]);
		this.#failed = true;
		this.#options.host.statusChanged();
		this.#changed();
	}

	#io(args: readonly string[], timeline: DemoTimeline): DemoShellIo {
		return {
			args,
			changeDirectory: (place) => {
				this.#place = place;
				this.#options.host.statusChanged();
			},
			clear: () => {
				this.#output.length = 0;
			},
			columns: this.#columns,
			environment: this.#options.environment,
			launch: (program) => {
				this.#options.host.launch(program);
			},
			launchAgent: (label: DemoAgentLabel) => {
				const preamble = this.#output.at(-1);
				const lines = preamble === undefined || typeof preamble === 'function' ? [] : [preamble];
				this.#options.host.launch(
					this.#options.environment.agentProgram(label, lines, this.#place),
				);
			},
			now: () => timeline.now(),
			place: this.#place,
			print: (...lines) => {
				if (!timeline.disposed) this.#print(...lines);
			},
			wait: (milliseconds) => timeline.wait(milliseconds),
		};
	}

	#key(key: DemoKey): void {
		switch (key) {
			case 'enter':
				this.#submit();
				return;
			case 'backspace':
				if (this.#caret === 0) return;
				this.#input.splice(this.#caret - 1, 1);
				this.#caret -= 1;
				break;
			case 'delete':
				this.#input.splice(this.#caret, 1);
				break;
			case 'left':
				this.#caret = Math.max(0, this.#caret - 1);
				break;
			case 'right':
				if (!this.#acceptGhost()) this.#caret = Math.min(this.#input.length, this.#caret + 1);
				break;
			case 'home':
				this.#caret = 0;
				break;
			case 'end':
				if (!this.#acceptGhost()) this.#caret = this.#input.length;
				break;
			case 'kill-line':
				this.#input.splice(0, this.#caret);
				this.#caret = 0;
				break;
			case 'clear-screen':
				this.#output.length = 0;
				break;
			case 'interrupt':
				this.#print([...promptLine(this.#place, this.#failed), span(`${this.#input.join('')}^C`)]);
				this.#input = [];
				this.#caret = 0;
				this.#historyIndex = null;
				break;
			case 'up':
			case 'down':
				this.#browseHistory(key === 'up' ? -1 : 1);
				break;
			case 'tab':
				this.#complete();
				break;
			case 'end-of-input':
			case 'escape':
				return;
		}
		this.#changed();
	}

	/** The rest of the offered command after what was typed, while the caret is at the end. */
	#ghost(): string | null {
		const [next] = this.#suggestions;
		const typed = this.#input.join('');
		if (next === undefined || this.#caret !== this.#input.length || !next.startsWith(typed)) {
			return null;
		}
		return next.length === typed.length ? null : next.slice(typed.length);
	}

	#acceptGhost(): boolean {
		const ghost = this.#ghost();
		if (ghost === null) return false;
		this.#input.push(...ghost);
		this.#caret = this.#input.length;
		return true;
	}

	#browseHistory(step: -1 | 1): void {
		if (this.#history.length === 0) return;
		if (this.#historyIndex === null) {
			if (step === 1) return;
			this.#draft = this.#input;
			this.#historyIndex = this.#history.length - 1;
		} else {
			const next = this.#historyIndex + step;
			if (next >= this.#history.length) {
				this.#historyIndex = null;
				this.#input = this.#draft;
				this.#caret = this.#input.length;
				return;
			}
			this.#historyIndex = Math.max(0, next);
		}
		this.#input = [...(this.#history[this.#historyIndex] ?? '')];
		this.#caret = this.#input.length;
	}

	/** Completes the word before the caret when one command or entry starts with it. */
	#complete(): void {
		const before = this.#input.slice(0, this.#caret).join('');
		const start = before.lastIndexOf(' ') + 1;
		const word = before.slice(start);
		const candidates =
			start === 0
				? [...DEMO_SHELL_COMMANDS.keys()]
				: (this.#options.environment.listDirectory(this.#place.path) ?? []).map((entry) =>
						entry.directory ? `${entry.name}/` : entry.name,
					);
		const matches = candidates.filter((candidate) => candidate.startsWith(word));
		const [only] = matches;
		if (only === undefined || matches.length !== 1) return;
		const completion = [...only.slice(word.length), ...(only.endsWith('/') ? [] : [' '])];
		this.#input.splice(this.#caret, 0, ...completion);
		this.#caret += completion.length;
	}

	#print(...lines: readonly DemoShellOutput[]): void {
		this.#output.push(...lines);
		if (this.#output.length > MAXIMUM_OUTPUT_ROWS) {
			this.#output.splice(0, this.#output.length - MAXIMUM_OUTPUT_ROWS);
		}
		this.#changed();
	}

	#rows(entry: DemoShellOutput, width: number, intl: IntlShape): readonly DemoLine[] {
		const cached = this.#wrapped.get(entry);
		if (cached?.width === width && cached.locale === intl.locale) return cached.rows;
		const line = typeof entry === 'function' ? entry(intl) : entry;
		const rows = line.length === 0 ? [line] : hardWrapDemoLine(line, Math.max(1, width));
		this.#wrapped.set(entry, { locale: intl.locale, rows, width });
		return rows;
	}

	#submit(): void {
		const line = this.#input.join('');
		this.#print([...promptLine(this.#place, this.#failed), span(line)]);
		this.#input = [];
		this.#caret = 0;
		this.#historyIndex = null;
		if (line.trim().length > 0 && this.#history.at(-1) !== line) this.#history.push(line);
		if (this.#suggestions[0] === line.trim()) this.#suggestions = this.#suggestions.slice(1);
		this.#execute(line);
		this.#changed();
	}
}
