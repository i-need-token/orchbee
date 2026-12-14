import type { IntlShape } from '@orchbee/i18n';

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
	readonly host: DemoProgramHost;
	readonly place: DemoShellPlace;
	readonly timeline: DemoTimeline;
}

interface RunningJob {
	readonly command: string;
	readonly timeline: DemoTimeline;
}

function promptLine(place: DemoShellPlace, failed: boolean): DemoLine {
	if (place.machine !== undefined) {
		const { label, shell } = place.machine;
		return [
			span(`dev@${label}`, { bold: true, foreground: 'cyan' }),
			span(shell === 'bash' ? `:${place.display}$ ` : ` ${place.display} % `),
		];
	}
	return [
		span(place.display, { bold: true, foreground: 'cyan' }),
		...(place.repository === null
			? []
			: [span(' '), span(place.repository.branch, { foreground: 'brightBlack' })]),
		span(' ❯ ', { foreground: failed ? 'red' : 'magenta' }),
	];
}

/**
 * A login shell in a demo terminal, as the tour types into it: a prompt that takes text and runs it
 * on Enter, the commands in {@link DEMO_SHELL_COMMANDS} and the scene's own, commands that keep
 * running until they end, and Agent CLIs that take over the terminal until they exit.
 */
export class DemoShell implements DemoProgram {
	readonly #options: DemoShellOptions;
	readonly #output: DemoShellOutput[] = [];
	readonly #place: DemoShellPlace;
	readonly #wrapped = new WeakMap<
		object,
		{ readonly locale: string; readonly rows: readonly DemoLine[]; readonly width: number }
	>();
	#disposed = false;
	#failed = false;
	#input = '';
	#job: RunningJob | null = null;

	public constructor(options: DemoShellOptions) {
		this.#options = options;
		this.#place = options.place;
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

	/** Text goes to the prompt, and Enter runs it. */
	public input(input: DemoTerminalInput): void {
		if (this.#disposed || this.#job !== null) return;
		if (input.kind === 'text') {
			this.#input += input.text;
			this.#changed();
		} else {
			this.#submit();
		}
	}

	public render(size: DemoScreenSize, context: DemoRenderContext): DemoScreenContent {
		const lines: DemoLine[] = [];
		for (const entry of this.#output) {
			for (const row of this.#rows(entry, size.columns, context.intl)) lines.push(row);
		}
		let cursor: { column: number; row: number } | null = null;
		if (this.#job === null) {
			const prompt = promptLine(this.#place, this.#failed);
			const before = demoLineWidth(prompt) + demoTextWidth(this.#input);
			const columns = Math.max(1, size.columns);
			cursor = { column: before % columns, row: lines.length + Math.floor(before / columns) };
			lines.push(...hardWrapDemoLine([...prompt, span(this.#input)], columns));
		}
		const overflow = Math.max(0, lines.length - size.rows, (cursor?.row ?? 0) - size.rows + 1);
		return {
			cursor: cursor === null ? null : { column: cursor.column, row: cursor.row - overflow },
			lines: overflow === 0 ? lines : lines.slice(overflow),
			title: this.status().title,
		};
	}

	/** Runs `command` at once, as if it was typed before anyone looked. */
	public run(command: string): void {
		if (this.#job !== null) return;
		this.#input = command;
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

	#io(args: readonly string[], timeline: DemoTimeline): DemoShellIo {
		return {
			args,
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
		const line = this.#input;
		this.#print([...promptLine(this.#place, this.#failed), span(line)]);
		this.#input = '';
		this.#execute(line);
		this.#changed();
	}
}
