import {
	demoLineWidth,
	padDemoLine,
	span,
	truncateDemoLine,
	wrapDemoLine,
	type DemoLine,
	type DemoStyle,
} from '../../screen';
import type { DemoAgentLabel, DemoAgentReport } from '../../terminal';

/** One changed line of a file, as an Agent shows an edit it made or asks to make. */
export interface DemoDiffLine {
	/** Its number in the file: in the new text, or in the old one for a removed line. */
	readonly line: number;
	readonly sign: ' ' | '+' | '-';
	readonly text: string;
}

interface DemoToolView {
	readonly argument: string;
	readonly detail: readonly DemoDiffLine[];
	/** Lines folded away after `detail`, as a CLI shows only the start of a long file it wrote. */
	readonly hidden: number;
	readonly name: string;
	readonly result: string | null;
	readonly running: boolean;
}

interface DemoQuestionView {
	/** An edit to the file `target`, or the shell command `target`. */
	readonly kind: 'command' | 'edit';
	readonly options: readonly string[];
	readonly preview: readonly DemoDiffLine[];
	readonly selected: number;
	readonly target: string;
}

interface DemoActivityView {
	/** How long the turn has run, in the story's time. */
	readonly elapsedSeconds: number;
	readonly frame: number;
	readonly verb: string;
}

/** A turn that ended while work it started runs on in the background. */
interface DemoHandOverView {
	readonly elapsedSeconds: number;
	/** What runs on, such as `1 shell`. */
	readonly running: string;
}

interface DemoInputView {
	/** Shown while the person has typed nothing. */
	readonly hint: string | null;
	readonly text: string;
}

interface DemoInputLines {
	readonly cursor: { readonly column: number; readonly row: number };
	readonly lines: readonly DemoLine[];
}

/** What an Agent's terminal title reports. */
interface DemoTitleView {
	/** The last part of the directory the Agent runs in. */
	readonly folder: string;
	readonly state: DemoAgentReport['state'];
	readonly task: string | null;
}

/**
 * How one Agent CLI draws itself: its welcome, the person's prompts, its tool calls and replies, its
 * spinner, its approval question and its composer. Each draws in the provider's own English, as the
 * real programs do.
 */
export interface DemoAgentLook {
	readonly command: string;
	/** What the empty composer suggests. */
	readonly composerHint: string;
	readonly label: DemoAgentLabel;
	readonly productName: string;
	readonly verbs: readonly string[];
	activity(view: DemoActivityView, width: number): DemoLine[];
	banner(width: number, directory: string): DemoLine[];
	footer(width: number, directory: string, notice: string | null): DemoLine[];
	/** The line a turn ends on while work it started runs on; a CLI without one shows nothing. */
	readonly handOver?: ((view: DemoHandOverView, width: number) => DemoLine[]) | undefined;
	input(view: DemoInputView, width: number): DemoInputLines;
	message(text: string, width: number): DemoLine[];
	note(text: string, width: number): DemoLine[];
	prompt(text: string, width: number): DemoLine[];
	question(view: DemoQuestionView, width: number): DemoLine[];
	/** The question and its choices when the Agent asks to edit `target`. */
	editApproval(target: string): DemoApproval;
	/** The question and its choices when the Agent asks to run the shell command `command`. */
	commandApproval(command: string): DemoApproval;
	/** The terminal title, as the CLI sets it. */
	title(view: DemoTitleView): string;
	/** Whether the title names the task; Gemini CLI's names only its state and folder. */
	readonly titleNamesTask: boolean;
	tool(view: DemoToolView, width: number): DemoLine[];
	/** The names the CLI shows for reading, editing, writing and running a command. */
	readonly tools: Readonly<Record<DemoToolKind, string>>;
}

type DemoToolKind = 'edit' | 'read' | 'run' | 'write';

/** A question an Agent asks before it acts, with its choices; the first approves, the last declines. */
interface DemoApproval {
	readonly options: readonly string[];
	readonly question: string;
}

const DIM: DemoStyle = { dim: true };
const BOLD: DemoStyle = { bold: true };
const BORDER: DemoStyle = { foreground: 'brightBlack' };
const ADDED: DemoStyle = { foreground: 'green' };
const REMOVED: DemoStyle = { foreground: 'red' };
const DIFF_STYLES: Readonly<Record<DemoDiffLine['sign'], DemoStyle>> = {
	' ': DIM,
	'+': ADDED,
	'-': REMOVED,
};
const BRAILLE = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'] as const;
const CLAUDE_STARS = ['·', '✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳', '✢'] as const;

const CLAUDE_ORANGE = 0xd9_77_57;
const CODEX_BLUE = 0x5d_6b_ff;
const GEMINI_PURPLE = 0xa2_74_e8;
const OPENCODE_SLATE = 0x5b_6b_86;

/** Gemini CLI titles its terminal with its state and folder, never a task. */
const GEMINI_TITLE_STATES: Readonly<Record<DemoAgentReport['state'], string>> = {
	blocked: '✋  Action Required',
	done: '◇  Ready',
	idle: '◇  Ready',
	working: '✦  Working…',
};

function frameOf(frames: readonly string[], frame: number): string {
	return frames[frame % frames.length] ?? frames[0] ?? ' ';
}

/** A turn's running time as the CLIs count it: seconds, then minutes, then hours. */
function elapsed(seconds: number): string {
	if (seconds < 60) return `${seconds}s`;
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
	return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/** Wraps `body` after `lead`, with every later row indented under the body's first character. */
function hanging(lead: DemoLine, body: DemoLine, width: number): DemoLine[] {
	const indent = demoLineWidth(lead);
	return wrapDemoLine([...lead, ...body], width, indent);
}

/** Draws a rounded box around `content`, wrapping it to the inside width. */
function box(content: readonly DemoLine[], width: number, border: DemoStyle): DemoLine[] {
	if (width < 6) return content.map((line) => truncateDemoLine(line, Math.max(0, width)));
	const inner = width - 4;
	const rows: DemoLine[] = [[span(`╭${'─'.repeat(width - 2)}╮`, border)]];
	for (const line of content) {
		const wrapped = line.length === 0 ? [[]] : wrapDemoLine(line, inner);
		for (const row of wrapped) {
			rows.push([span('│ ', border), ...padDemoLine(row, inner), span(' │', border)]);
		}
	}
	rows.push([span(`╰${'─'.repeat(width - 2)}╯`, border)]);
	return rows;
}

function diffLines(
	detail: readonly DemoDiffLine[],
	width: number,
	indent: number,
	hidden = 0,
): DemoLine[] {
	const lines = detail.map((line) => {
		const style = DIFF_STYLES[line.sign];
		return truncateDemoLine(
			[
				span(' '.repeat(indent)),
				span(`${String(line.line).padStart(3)} `, DIM),
				span(`${line.sign} ${line.text}`, style),
			],
			width,
		);
	});
	if (hidden > 0) {
		lines.push(
			truncateDemoLine([span(' '.repeat(indent)), span(`… +${hidden} lines`, DIM)], width),
		);
	}
	return lines;
}

/** Each line of a tool's result under `lead`, the later ones indented as far as the first's text. */
function resultLines(
	lead: DemoLine,
	result: string | null,
	width: number,
	style: DemoStyle,
): DemoLine[] {
	if (result === null) return [];
	const indent = demoLineWidth(lead);
	return result
		.split('\n')
		.flatMap((line, index) =>
			hanging(index === 0 ? lead : [span(' '.repeat(indent))], [span(line, style)], width),
		);
}

/** What a question shows of its subject: the changed lines of an edit, or the command to run. */
function questionSubject(
	view: DemoQuestionView,
	width: number,
	indent: number,
	commandStyle: DemoStyle,
): DemoLine[] {
	return view.kind === 'edit'
		? diffLines(view.preview, width, indent)
		: wrapDemoLine([span(' '.repeat(indent)), span(view.target, commandStyle)], width, indent);
}

/** Places `left` and `right` on one row, `right` flush with the edge while both fit. */
function spread(left: DemoLine, right: DemoLine, width: number): DemoLine {
	const gap = width - demoLineWidth(left) - demoLineWidth(right);
	return gap < 2 ? truncateDemoLine(left, width) : [...left, span(' '.repeat(gap)), ...right];
}

function inputInBox(
	view: DemoInputView,
	width: number,
	marker: DemoLine,
	border: DemoStyle,
): DemoInputLines {
	const typed = view.text.length > 0;
	const content: DemoLine = [...marker, typed ? span(view.text) : span(view.hint ?? '', DIM)];
	const lines = box([content], width, border);
	const inner = Math.max(1, width - 4);
	const textWidth = demoLineWidth(marker) + (typed ? demoLineWidth([span(view.text)]) : 0);
	const rowsBefore = Math.floor(textWidth / inner);
	return {
		cursor: { column: 2 + (textWidth % inner), row: 1 + rowsBefore },
		lines,
	};
}

const claudeLook: DemoAgentLook = {
	command: 'claude',
	composerHint: 'Try "write a test for <filepath>"',
	label: 'claude',
	productName: 'Claude Code',
	tools: { edit: 'Update', read: 'Read', run: 'Bash', write: 'Write' },
	verbs: ['Cogitating', 'Pondering', 'Brewing', 'Noodling', 'Churning', 'Synthesizing'],
	activity: ({ elapsedSeconds, frame, verb }, width) => [
		truncateDemoLine(
			[
				span(`${frameOf(CLAUDE_STARS, frame)} `, { foreground: CLAUDE_ORANGE }),
				span(`${verb}… `, { foreground: CLAUDE_ORANGE }),
				span(`(${elapsed(elapsedSeconds)} · esc to interrupt)`, DIM),
			],
			width,
		),
	],
	banner: (width, directory) =>
		box(
			[
				[
					span('✻', { foreground: CLAUDE_ORANGE }),
					span(' Welcome to '),
					span('Claude Code', BOLD),
					span('!'),
				],
				[],
				[span('/help for help, /status for your current setup', DIM)],
				[],
				[span(`cwd: ${directory}`, DIM)],
			],
			Math.min(width, 58),
			{ foreground: CLAUDE_ORANGE },
		),
	commandApproval: (command) => ({
		options: [
			'Yes',
			`Yes, and don't ask again for ${command.split(' ')[0] ?? command} commands`,
			'No, and tell Claude what to do differently (esc)',
		],
		question: 'Do you want to proceed?',
	}),
	editApproval: (target) => ({
		options: [
			'Yes',
			"Yes, and don't ask again this session",
			'No, and tell Claude what to do differently',
		],
		question: `Do you want to make this edit to ${target}?`,
	}),
	footer: (width, _directory, notice) => [
		truncateDemoLine([span(notice === null ? '  ? for shortcuts' : `  ${notice}`, DIM)], width),
	],
	handOver: ({ elapsedSeconds, running }, width) =>
		hanging(
			[span('✻ ', { foreground: CLAUDE_ORANGE })],
			[span(`Worked for ${elapsed(elapsedSeconds)} · ${running} still running`, DIM)],
			width,
		),
	input: (view, width) => inputInBox(view, width, [span('> ')], BORDER),
	message: (text, width) => hanging([span('● ')], [span(text)], width),
	note: (text, width) => hanging([span('  ⎿  ', DIM)], [span(text, DIM)], width),
	prompt: (text, width) => hanging([span('> ', DIM)], [span(text, DIM)], width),
	question: (view, width) => {
		const { kind, options, selected, target } = view;
		const approval =
			kind === 'edit' ? claudeLook.editApproval(target) : claudeLook.commandApproval(target);
		return box(
			[
				[
					span(kind === 'edit' ? 'Edit file' : 'Bash command', {
						bold: true,
						foreground: CLAUDE_ORANGE,
					}),
				],
				...(kind === 'edit' ? [[span(target, DIM)]] : []),
				...questionSubject(view, Math.max(1, width - 4), kind === 'edit' ? 0 : 2, BOLD),
				[],
				[span(approval.question)],
				...options.map(
					(option, index): DemoLine => [
						span(index === selected ? '❯ ' : '  ', { foreground: CLAUDE_ORANGE }),
						span(
							`${index + 1}. ${option}`,
							index === selected ? { foreground: CLAUDE_ORANGE } : undefined,
						),
					],
				),
			],
			width,
			{ foreground: CLAUDE_ORANGE },
		);
	},
	title: ({ state, task }) => `${state === 'working' ? '✶' : '✳'} ${task ?? 'Claude Code'}`,
	titleNamesTask: true,
	tool: ({ argument, detail, hidden, name, result, running }, width) => [
		...hanging(
			[span('● ', running ? DIM : { foreground: 'green' })],
			[span(name, BOLD), span(`(${argument})`)],
			width,
		),
		...resultLines([span('  ⎿  ', DIM)], result, width, DIM),
		...diffLines(detail, width, 6, hidden),
	],
};

const codexLook: DemoAgentLook = {
	command: 'codex',
	composerHint: 'Ask Codex to do anything',
	label: 'codex',
	productName: 'Codex',
	tools: { edit: 'Edited', read: 'Read', run: 'Ran', write: 'Added' },
	verbs: ['Working'],
	activity: ({ elapsedSeconds, frame }, width) => [
		truncateDemoLine(
			[
				span('• ', { foreground: frame % 2 === 0 ? CODEX_BLUE : 'brightBlack' }),
				span('Working', BOLD),
				span(` (${elapsed(elapsedSeconds)} • esc to interrupt)`, DIM),
			],
			width,
		),
	],
	banner: (width, directory) =>
		box(
			[
				[span('>_ ', DIM), span('OpenAI Codex', BOLD), span(' (v0.46.0)', DIM)],
				[],
				[
					span('model:     ', DIM),
					span('gpt-5-codex'),
					span('   /model to change', { foreground: 'cyan' }),
				],
				[span('directory: ', DIM), span(directory)],
			],
			Math.min(width, 56),
			BORDER,
		),
	commandApproval: () => ({
		options: [
			'Yes, proceed',
			"Yes, and don't ask again for this command",
			'No, and tell Codex what to do differently',
		],
		question: 'Would you like to run the following command?',
	}),
	editApproval: () => ({
		options: [
			'Yes, proceed',
			"Yes, and don't ask again for these files",
			'No, and tell Codex what to do differently',
		],
		question: 'Would you like to make the following edits?',
	}),
	footer: (width, _directory, notice) => [
		truncateDemoLine(
			[
				span(
					notice === null ? '  ⏎ send   ⇧⏎ newline   ⌃T transcript   ⌃C quit' : `  ${notice}`,
					DIM,
				),
			],
			width,
		),
	],
	input: (view, width) => {
		const typed = view.text.length > 0;
		const line: DemoLine = [span('› ', BOLD), typed ? span(view.text) : span(view.hint ?? '', DIM)];
		const lines = wrapDemoLine(line, width, 2);
		const textWidth = 2 + (typed ? demoLineWidth([span(view.text)]) : 0);
		return {
			cursor: {
				column: textWidth % Math.max(1, width),
				row: Math.floor(textWidth / Math.max(1, width)),
			},
			lines,
		};
	},
	message: (text, width) => hanging([span('• ')], [span(text)], width),
	note: (text, width) => hanging([span('  └ ', DIM)], [span(text, DIM)], width),
	prompt: (text, width) =>
		hanging([span('› ', { bold: true, foreground: CODEX_BLUE })], [span(text)], width),
	question: (view, width) => [
		[
			span(
				(view.kind === 'edit'
					? codexLook.editApproval(view.target)
					: codexLook.commandApproval(view.target)
				).question,
				BOLD,
			),
		],
		...(view.kind === 'edit' ? [[span(`  ${view.target}`, DIM)]] : []),
		...questionSubject(view, width, 2, { foreground: CODEX_BLUE }),
		[],
		...view.options.map(
			(option, index): DemoLine => [
				span(index === view.selected ? '› ' : '  ', { foreground: CODEX_BLUE }),
				span(`${index + 1}. ${option}`, index === view.selected ? { foreground: CODEX_BLUE } : DIM),
			],
		),
	],
	title: ({ state, task }) => `${state === 'working' ? '◐' : '·'} ${task ?? 'Codex'}`,
	titleNamesTask: true,
	tool: ({ argument, detail, hidden, name, result, running }, width) => [
		...hanging(
			[span('• ', running ? DIM : { foreground: 'green' })],
			[span(name, BOLD), span(` ${argument}`)],
			width,
		),
		...resultLines([span('  └ ', DIM)], result, width, DIM),
		...diffLines(detail, width, 4, hidden),
	],
};

const geminiLook: DemoAgentLook = {
	command: 'gemini',
	composerHint: '  Type your message or @path/to/file',
	label: 'gemini',
	productName: 'Gemini CLI',
	tools: { edit: 'Edit', read: 'ReadFile', run: 'Shell', write: 'WriteFile' },
	verbs: ['Thinking', 'Reticulating splines', 'Consulting the docs'],
	activity: ({ elapsedSeconds, frame, verb }, width) => [
		truncateDemoLine(
			[
				span(`${frameOf(BRAILLE, frame)} `, { foreground: GEMINI_PURPLE }),
				span(`${verb}… `, { foreground: GEMINI_PURPLE }),
				span(`(esc to cancel, ${elapsed(elapsedSeconds)})`, DIM),
			],
			width,
		),
	],
	banner: (width) => [
		[
			span('✦ ', { foreground: GEMINI_PURPLE }),
			span('Gemini CLI', { bold: true, foreground: GEMINI_PURPLE }),
		],
		[],
		[span('Tips for getting started:')],
		...wrapDemoLine([span('1. Ask questions, edit files, or run commands.')], width, 3),
		...wrapDemoLine([span('2. Be specific for the best results.')], width, 3),
		...wrapDemoLine(
			[span('3. '), span('/help', { foreground: GEMINI_PURPLE }), span(' for more information.')],
			width,
			3,
		),
	],
	commandApproval: (command) => ({
		options: ['Yes, allow once', 'Yes, allow always', 'No, suggest changes (esc)'],
		question: `Allow execution of: '${command.split(' ')[0] ?? command}'?`,
	}),
	editApproval: () => ({
		options: ['Yes, allow once', 'Yes, allow always', 'No, suggest changes (esc)'],
		question: 'Apply this change?',
	}),
	footer: (width, directory, notice) => [
		notice === null
			? spread(
					[span(directory, { foreground: 'cyan' })],
					[span('gemini-2.5-pro ', { foreground: GEMINI_PURPLE }), span('(97% context left)', DIM)],
					width,
				)
			: truncateDemoLine([span(notice, DIM)], width),
	],
	input: (view, width) =>
		inputInBox(view, width, [span('> ', { foreground: GEMINI_PURPLE })], BORDER),
	message: (text, width) =>
		hanging([span('✦ ', { foreground: GEMINI_PURPLE })], [span(text)], width),
	note: (text, width) => hanging([span('ℹ ', { foreground: 'yellow' })], [span(text, DIM)], width),
	prompt: (text, width) => hanging([span('> ', DIM)], [span(text, DIM)], width),
	question: (view, width) =>
		box(
			[
				[
					span('? ', { foreground: 'yellow' }),
					span(view.kind === 'edit' ? `Edit ${view.target}` : 'Shell', BOLD),
				],
				...questionSubject(view, Math.max(1, width - 4), 0, BOLD),
				[],
				[
					span(
						(view.kind === 'edit'
							? geminiLook.editApproval(view.target)
							: geminiLook.commandApproval(view.target)
						).question,
					),
				],
				...view.options.map(
					(option, index): DemoLine => [
						span(index === view.selected ? '● ' : '  ', { foreground: 'green' }),
						span(
							`${index + 1}. ${option}`,
							index === view.selected ? { foreground: 'green' } : undefined,
						),
					],
				),
			],
			width,
			{ foreground: 'yellow' },
		),
	title: ({ folder, state }) => `${GEMINI_TITLE_STATES[state]} (${folder})`,
	titleNamesTask: false,
	tool: ({ argument, detail, hidden, name, result, running }, width) =>
		box(
			[
				[
					span(running ? '⊷  ' : '✓  ', running ? DIM : { foreground: 'green' }),
					span(name, BOLD),
					span(` ${argument}`, DIM),
				],
				...(result === null ? [] : result.split('\n').map((line): DemoLine => [span(line, DIM)])),
				...diffLines(detail, Math.max(1, width - 4), 0, hidden),
			],
			width,
			BORDER,
		),
};

const opencodeLook: DemoAgentLook = {
	command: 'opencode',
	composerHint: 'Ask anything…',
	label: 'opencode',
	productName: 'opencode',
	tools: { edit: 'Edit', read: 'Read', run: 'Bash', write: 'Write' },
	verbs: ['Working'],
	activity: ({ frame }, width) => {
		const position = frame % 4;
		const blocks = Array.from({ length: 4 }, (_, index) => (index <= position ? '■' : '⬝')).join(
			'',
		);
		return [
			truncateDemoLine(
				[span(`${blocks} `, { foreground: OPENCODE_SLATE }), span('Working…', DIM)],
				width,
			),
		];
	},
	banner: (width) => [
		[span('opencode', BOLD), span(' v1.0.0', DIM)],
		[],
		truncateDemoLine(
			[
				span('/new', { foreground: OPENCODE_SLATE }),
				span(' new session   ', DIM),
				span('/help', { foreground: OPENCODE_SLATE }),
				span(' show help', DIM),
			],
			width,
		),
	],
	commandApproval: () => ({
		options: ['Allow once', 'Allow always', 'Reject'],
		question: 'Permission required: bash',
	}),
	editApproval: (target) => ({
		options: ['Allow once', 'Allow always', 'Reject'],
		question: `Permission required: edit ${target}`,
	}),
	footer: (width, _directory, notice) => [
		notice === null
			? spread(
					[span('enter', BOLD), span(' send  ', DIM), span('ctrl+p', BOLD), span(' commands', DIM)],
					[span('Build ', { foreground: OPENCODE_SLATE }), span('claude-sonnet-4', DIM)],
					width,
				)
			: truncateDemoLine([span(notice, DIM)], width),
	],
	input: (view, width) =>
		inputInBox(view, width, [span('┃ ', { foreground: OPENCODE_SLATE }), span('> ', BOLD)], BORDER),
	message: (text, width) => wrapDemoLine([span(text)], width),
	note: (text, width) => hanging([span('  ', DIM)], [span(text, DIM)], width),
	prompt: (text, width) =>
		hanging([span('┃ ', { foreground: OPENCODE_SLATE })], [span(text)], width),
	question: (view, width) =>
		box(
			[
				[
					span('△ ', { foreground: 'yellow' }),
					span(
						(view.kind === 'edit'
							? opencodeLook.editApproval(view.target)
							: opencodeLook.commandApproval(view.target)
						).question,
						BOLD,
					),
				],
				...questionSubject(view, Math.max(1, width - 4), 0, BOLD),
				[],
				view.options.flatMap(
					(option, index): DemoLine => [
						span(
							` ${option} `,
							index === view.selected ? { inverse: true, foreground: OPENCODE_SLATE } : DIM,
						),
						span('  '),
					],
				),
			],
			width,
			{ foreground: 'yellow' },
		),
	title: ({ state, task }) => `${state === 'working' ? '◑' : '·'} ${task ?? 'opencode'}`,
	titleNamesTask: true,
	tool: ({ argument, detail, hidden, name, result, running }, width) => [
		...hanging(
			[span('→ ', running ? DIM : { foreground: OPENCODE_SLATE })],
			[span(name, running ? DIM : BOLD), span(` ${argument}`, DIM)],
			width,
		),
		...resultLines([span('  ')], result, width, DIM),
		...diffLines(detail, width, 2, hidden),
	],
};

const LOOKS: Readonly<Record<DemoAgentLabel, DemoAgentLook>> = {
	claude: claudeLook,
	codex: codexLook,
	gemini: geminiLook,
	opencode: opencodeLook,
};

export function demoAgentLook(label: DemoAgentLabel): DemoAgentLook {
	return LOOKS[label];
}
