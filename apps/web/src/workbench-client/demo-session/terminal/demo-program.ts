import type { IntlShape, MessageDescriptor } from '@orchbee/i18n';
import type { ProjectedTerminalCommand } from '@orchbee/workbench-client-protocol';

import type { DemoRaster, DemoScreenContent, DemoScreenSize, DemoStyleTable } from '../screen';

/**
 * Text a program shows: literal, as a program prints it, or a message the page's language formats
 * each time the screen is drawn, so a language change reaches what is already on the screen.
 */
export type DemoText =
	| string
	| {
			readonly message: MessageDescriptor;
			readonly values?: Readonly<Record<string, number | string>> | undefined;
	  };

/** The keys a demo program answers; everything else a person types arrives as text. */
export type DemoKey =
	| 'backspace'
	| 'clear-screen'
	| 'delete'
	| 'down'
	| 'end'
	| 'enter'
	| 'end-of-input'
	| 'escape'
	| 'home'
	| 'interrupt'
	| 'kill-line'
	| 'left'
	| 'right'
	| 'tab'
	| 'up';

export type DemoTerminalInput =
	| { readonly kind: 'key'; readonly key: DemoKey }
	| { readonly kind: 'text'; readonly text: string };

/** What a surface sends its terminal as the person types, pastes, uses the mouse or moves focus. */
export type DemoTerminalCommand = Extract<
	ProjectedTerminalCommand,
	{ readonly kind: 'focus-input' | 'key-input' | 'mouse-input' | 'paste-input' | 'text-input' }
>;

/** The size of one cell in pixels, as the surface that shows a terminal lays its cells out. */
export interface DemoCellSize {
	readonly height: number;
	readonly width: number;
}

export interface DemoRenderContext {
	readonly intl: IntlShape;
}

/** The Agent providers whose screens the demo draws, by the labels the Workbench knows them by. */
export type DemoAgentLabel = 'agy' | 'claude' | 'codex' | 'opencode';

/** The provider ID `orchbee agent start` takes for each of them. */
export const DEMO_AGENT_PROVIDERS: Readonly<Record<DemoAgentLabel, string>> = {
	agy: 'antigravity',
	claude: 'claude-code',
	codex: 'codex',
	opencode: 'opencode',
};

/** What the Server would observe of an Agent: who it is and what it is doing. */
export interface DemoAgentReport {
	readonly label: DemoAgentLabel;
	/** `blocked` waits for the person. */
	readonly state: 'blocked' | 'done' | 'idle' | 'working';
}

/** What a terminal's program reports between draws, as its title and the Agent it runs. */
export interface DemoProgramStatus {
	readonly agent: DemoAgentReport | null;
	/** The absolute directory the program stands in, as a shell reports it with OSC 7. */
	readonly directory: string;
	/** The terminal title the program sets, as a program sets it with OSC 0. */
	readonly title: string;
}

/** What a program asks of the terminal that runs it. */
export interface DemoProgramHost {
	/** Ends this program, so the program it started over shows again; the first program never ends. */
	exit(): void;
	/** Starts a program over this one, as a shell runs a command in the foreground. */
	launch(program: DemoProgramFactory): void;
	/** The screen changed, so it is drawn again wherever it shows. */
	screenChanged(): void;
	/** The title or the Agent report changed. */
	statusChanged(): void;
}

/**
 * A program a demo terminal runs, in place of a process: it keeps its own state, lays it out for any
 * size when asked, and answers what a person types.
 */
export interface DemoProgram {
	dispose(): void;
	input(input: DemoTerminalInput): void;
	render(size: DemoScreenSize, context: DemoRenderContext): DemoScreenContent;
	status(context: DemoRenderContext): DemoProgramStatus;
	/**
	 * Takes a surface's input as the terminal protocol carries it, in place of `input`, as a
	 * program that reads every key, the mouse and focus does; without it, keys and text reach
	 * `input`.
	 */
	command?(command: DemoTerminalCommand): void;
	/**
	 * Draws its own screen into cells at `size`, in place of `render`, as a program that keeps a
	 * screen of its own does, with the modes it asks of its terminal.
	 */
	raster?(
		size: DemoScreenSize,
		cell: DemoCellSize,
		context: DemoRenderContext,
		styles: DemoStyleTable,
	): DemoRaster;
}

export type DemoProgramFactory = (host: DemoProgramHost) => DemoProgram;
