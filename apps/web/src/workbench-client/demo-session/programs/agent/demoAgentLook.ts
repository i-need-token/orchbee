import {
	demoLineWidth,
	padDemoLine,
	span,
	truncateDemoLine,
	wrapDemoLine,
	type DemoColor,
	type DemoLine,
	type DemoSchemeColor,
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
	readonly state: DemoAgentReport['state'];
	readonly task: string | null;
}

/**
 * How one Agent CLI draws itself: its welcome, the person's prompts, its tool calls and replies, its
 * spinner, its approval question and its composer. Each draws in the provider's own English, as the
 * real programs do.
 */
export interface DemoAgentLook {
	/** The color the CLI paints its whole screen; a CLI that leaves the terminal's own has none. */
	readonly background?: DemoColor | undefined;
	readonly command: string;
	/** What the empty composer suggests. */
	readonly composerHint: string;
	readonly label: DemoAgentLabel;
	readonly productName: string;
	readonly verbs: readonly string[];
	activity(view: DemoActivityView, width: number): DemoLine[];
	banner(width: number, directory: string): DemoLine[];
	/** The rows under the composer; `working` while a turn runs. */
	footer(width: number, directory: string, notice: string | null, working: boolean): DemoLine[];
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

/** How a CLI shows the changed lines of an edit. */
interface DemoDiffLook {
	/** The style of each kind of line, from its sign to its end. */
	readonly lines: Readonly<Record<DemoDiffLine['sign'], DemoStyle>>;
	readonly number: DemoStyle;
	/** Whether a changed line's style runs on to the screen's edge, as a CLI that tints lines does. */
	readonly toEdge: boolean;
}

const DIM: DemoStyle = { dim: true };
const BOLD: DemoStyle = { bold: true };
const BORDER: DemoStyle = { foreground: 'brightBlack' };
/** Antigravity CLI's spinner. */
const AGY_DOTS = ['⣾', '⣽', '⣻', '⢿', '⡿', '⣟', '⣯', '⣷'] as const;
const CLAUDE_STARS = ['·', '✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳', '✢'] as const;

function scheme(light: number, dark: number): DemoSchemeColor {
	return { dark, light };
}

/** Claude Code's light and dark themes, of which the person picked the one that suits the terminal. */
const CLAUDE = {
	brand: 0xd7_77_57,
	diffAdded: scheme(0x69_db_7c, 0x22_5c_2b),
	diffRemoved: scheme(0xff_a8_b4, 0x7a_29_36),
	permission: scheme(0x57_69_f7, 0xb1_b9_f9),
	promptBorder: scheme(0x8a_8a_8a, 0x88_88_88),
	success: scheme(0x2c_7a_39, 0x4e_ba_65),
	userMessage: scheme(0xf0_f0_f0, 0x37_37_37),
} as const;
const CLAUDE_DIFF: DemoDiffLook = {
	lines: {
		' ': DIM,
		'+': { background: CLAUDE.diffAdded },
		'-': { background: CLAUDE.diffRemoved },
	},
	number: DIM,
	toEdge: true,
};

/** Codex keeps to the terminal's palette, and tints the person's messages against its background. */
const CODEX_TINT: DemoColor = { shade: 0.1 };
const CODEX_DIFF: DemoDiffLook = {
	lines: { ' ': DIM, '+': { foreground: 'green' }, '-': { foreground: 'red' } },
	number: DIM,
	toEdge: false,
};

/** Antigravity CLI's Google colors, light or dark by the background it finds. */
const AGY = {
	addedBackground: scheme(0xe6_f4_ea, 0x0d_2e_16),
	blue: scheme(0x1a_73_e8, 0x8a_b4_f8),
	green: scheme(0x18_80_38, 0x81_c9_95),
	muted: scheme(0x5f_63_68, 0x9a_a0_a6),
	red: scheme(0xc5_22_1f, 0xf2_8b_82),
	removedBackground: scheme(0xfc_e8_e6, 0x3c_00_00),
	rule: scheme(0xda_dc_e0, 0x5f_63_68),
	spinner: 0x42_85_f4,
} as const;
const AGY_MUTED: DemoStyle = { foreground: AGY.muted };
const AGY_DIFF: DemoDiffLook = {
	lines: {
		' ': AGY_MUTED,
		'+': { background: AGY.addedBackground, foreground: AGY.green },
		'-': { background: AGY.removedBackground, foreground: AGY.red },
	},
	number: AGY_MUTED,
	toEdge: true,
};

/** opencode's own theme, light or dark by the background it finds, over the screen it paints. */
const OPENCODE = {
	background: scheme(0xff_ff_ff, 0x0a_0a_0a),
	border: scheme(0xb8_b8_b8, 0x48_48_48),
	diffAdded: scheme(0x1e_72_5c, 0x4f_d6_be),
	diffAddedBackground: scheme(0xd5_e5_d5, 0x20_30_3b),
	diffRemoved: scheme(0xc5_3b_53, 0xc5_3b_53),
	diffRemovedBackground: scheme(0xf7_d8_db, 0x37_22_2c),
	muted: scheme(0x8a_8a_8a, 0x80_80_80),
	panel: scheme(0xfa_fa_fa, 0x14_14_14),
	primary: scheme(0x3b_7d_d8, 0xfa_b2_83),
	warning: scheme(0xd6_8c_27, 0xf5_a7_42),
} as const;
const OPENCODE_MUTED: DemoStyle = { foreground: OPENCODE.muted };
const OPENCODE_PRIMARY: DemoStyle = { foreground: OPENCODE.primary };
const OPENCODE_DIFF: DemoDiffLook = {
	lines: {
		' ': OPENCODE_MUTED,
		'+': { background: OPENCODE.diffAddedBackground, foreground: OPENCODE.diffAdded },
		'-': { background: OPENCODE.diffRemovedBackground, foreground: OPENCODE.diffRemoved },
	},
	number: OPENCODE_MUTED,
	toEdge: true,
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
	look: DemoDiffLook,
	hidden = 0,
): DemoLine[] {
	const lines = detail.map((line) => {
		const style = look.lines[line.sign];
		const row = truncateDemoLine(
			[
				span(' '.repeat(indent)),
				span(`${String(line.line).padStart(3)} `, look.number),
				span(`${line.sign} ${line.text}`, style),
			],
			width,
		);
		return look.toEdge && line.sign !== ' ' ? padDemoLine(row, width, style) : row;
	});
	if (hidden > 0) {
		lines.push(
			truncateDemoLine([span(' '.repeat(indent)), span(`… +${hidden} lines`, look.number)], width),
		);
	}
	return lines;
}

/** Rows on a block of `background` that runs to the screen's edge, as a CLI sets a message off. */
function onBlock(rows: readonly DemoLine[], width: number, background: DemoColor): DemoLine[] {
	return rows.map((row) =>
		padDemoLine(
			row.map((piece) => span(piece.text, { ...piece.style, background })),
			width,
			{ background },
		),
	);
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
	diff: DemoDiffLook,
): DemoLine[] {
	return view.kind === 'edit'
		? diffLines(view.preview, width, indent, diff)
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
				span(`${frameOf(CLAUDE_STARS, frame)} `, { foreground: CLAUDE.brand }),
				span(`${verb}… `, { foreground: CLAUDE.brand }),
				span(`(${elapsed(elapsedSeconds)} · esc to interrupt)`, DIM),
			],
			width,
		),
	],
	banner: (width, directory) =>
		box(
			[
				[
					span('✻', { foreground: CLAUDE.brand }),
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
			{ foreground: CLAUDE.brand },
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
			[span('✻ ', { foreground: CLAUDE.brand })],
			[span(`Worked for ${elapsed(elapsedSeconds)} · ${running} still running`, DIM)],
			width,
		),
	input: (view, width) =>
		inputInBox(view, width, [span('> ')], { foreground: CLAUDE.promptBorder }),
	message: (text, width) => hanging([span('● ')], [span(text)], width),
	note: (text, width) => hanging([span('  ⎿  ', DIM)], [span(text, DIM)], width),
	prompt: (text, width) =>
		onBlock(hanging([span('> ', DIM)], [span(text)], width), width, CLAUDE.userMessage),
	question: (view, width) => {
		const { kind, options, selected, target } = view;
		const approval =
			kind === 'edit' ? claudeLook.editApproval(target) : claudeLook.commandApproval(target);
		return box(
			[
				[
					span(kind === 'edit' ? 'Edit file' : 'Bash command', {
						bold: true,
						foreground: CLAUDE.permission,
					}),
				],
				...(kind === 'edit' ? [[span(target, DIM)]] : []),
				...questionSubject(
					view,
					Math.max(1, width - 4),
					kind === 'edit' ? 0 : 2,
					BOLD,
					CLAUDE_DIFF,
				),
				[],
				[span(approval.question)],
				...options.map(
					(option, index): DemoLine => [
						span(index === selected ? '❯ ' : '  ', { foreground: CLAUDE.permission }),
						span(
							`${index + 1}. ${option}`,
							index === selected ? { foreground: CLAUDE.permission } : undefined,
						),
					],
				),
			],
			width,
			{ foreground: CLAUDE.permission },
		);
	},
	title: ({ state, task }) => `${state === 'working' ? '✶' : '✳'} ${task ?? 'Claude Code'}`,
	tool: ({ argument, detail, hidden, name, result, running }, width) => [
		...hanging(
			[span('● ', running ? DIM : { foreground: CLAUDE.success })],
			[span(name, BOLD), span(`(${argument})`)],
			width,
		),
		...resultLines([span('  ⎿  ', DIM)], result, width, DIM),
		...diffLines(detail, width, 6, CLAUDE_DIFF, hidden),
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
				span('• ', frame % 2 === 0 ? undefined : DIM),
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
	// The composer stands on a tinted block, a row taller than its text above and below.
	input: (view, width) => {
		const typed = view.text.length > 0;
		const line: DemoLine = [span('› ', BOLD), typed ? span(view.text) : span(view.hint ?? '', DIM)];
		const lines = wrapDemoLine(line, width, 2);
		const textWidth = 2 + (typed ? demoLineWidth([span(view.text)]) : 0);
		return {
			cursor: {
				column: textWidth % Math.max(1, width),
				row: 1 + Math.floor(textWidth / Math.max(1, width)),
			},
			lines: onBlock([[], ...lines, []], width, CODEX_TINT),
		};
	},
	message: (text, width) => hanging([span('• ')], [span(text)], width),
	note: (text, width) => hanging([span('  └ ', DIM)], [span(text, DIM)], width),
	prompt: (text, width) =>
		onBlock(
			[[], ...hanging([span('› ', { bold: true, dim: true })], [span(text)], width), []],
			width,
			CODEX_TINT,
		),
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
		...questionSubject(view, width, 2, {}, CODEX_DIFF),
		[],
		...view.options.map(
			(option, index): DemoLine => [
				span(index === view.selected ? '› ' : '  ', { foreground: 'cyan' }),
				span(`${index + 1}. ${option}`, index === view.selected ? { foreground: 'cyan' } : DIM),
			],
		),
	],
	title: ({ state, task }) => `${state === 'working' ? '◐' : '·'} ${task ?? 'Codex'}`,
	tool: ({ argument, detail, hidden, name, result, running }, width) => [
		...hanging(
			[span('• ', running ? DIM : { bold: true, foreground: 'green' })],
			[span(name, BOLD), span(` ${argument}`)],
			width,
		),
		...resultLines([span('  └ ', DIM)], result, width, DIM),
		...diffLines(detail, width, 4, CODEX_DIFF, hidden),
	],
};

const agyLook: DemoAgentLook = {
	command: 'agy',
	// The empty composer is a bare `>`.
	composerHint: '',
	label: 'agy',
	productName: 'Antigravity CLI',
	tools: { edit: 'Edit', read: 'Read', run: 'Run', write: 'Write' },
	verbs: ['Generating', 'Thinking'],
	activity: ({ elapsedSeconds, frame, verb }, width) => [
		truncateDemoLine(
			[
				span(`${frameOf(AGY_DOTS, frame)}  `, { foreground: AGY.spinner }),
				span(`${verb}... `),
				span(elapsed(elapsedSeconds), AGY_MUTED),
			],
			width,
		),
	],
	banner: (width, directory) => [
		truncateDemoLine([span('Antigravity CLI', BOLD), span(' v1.5.16', AGY_MUTED)], width),
		...wrapDemoLine([span(directory, AGY_MUTED)], width),
		[],
		...hanging(
			[span('└ ', AGY_MUTED)],
			[span('Tip: Use /cs to search in your codebase.', AGY_MUTED)],
			width,
		),
	],
	commandApproval: () => ({
		options: ['Yes', "Yes, and don't ask again for this command", 'No'],
		question: 'Do you want to proceed?',
	}),
	editApproval: () => ({
		options: ['Yes', "Yes, and don't ask again for this file", 'No'],
		question: 'Do you want to proceed?',
	}),
	footer: (width, _directory, notice, working) => [
		notice === null
			? spread(
					[span(working ? 'esc to cancel' : '? for shortcuts', AGY_MUTED)],
					[span('auto · Gemini 3 Pro · high', AGY_MUTED)],
					width,
				)
			: truncateDemoLine([span(notice, AGY_MUTED)], width),
	],
	input: (view, width) => {
		const rule: DemoLine = [span('─'.repeat(Math.max(0, width)), { foreground: AGY.rule })];
		const typed = view.text.length > 0;
		const line: DemoLine = [span('> '), typed ? span(view.text) : span(view.hint ?? '', AGY_MUTED)];
		const textWidth = 2 + (typed ? demoLineWidth([span(view.text)]) : 0);
		return {
			cursor: {
				column: textWidth % Math.max(1, width),
				row: 1 + Math.floor(textWidth / Math.max(1, width)),
			},
			lines: [rule, ...wrapDemoLine(line, width, 2), rule],
		};
	},
	message: (text, width) => hanging([span('  ')], [span(text)], width),
	note: (text, width) => hanging([span('└ ', AGY_MUTED)], [span(text, AGY_MUTED)], width),
	prompt: (text, width) => hanging([span('> ')], [span(text)], width),
	question: (view, width) => {
		const approval =
			view.kind === 'edit'
				? agyLook.editApproval(view.target)
				: agyLook.commandApproval(view.target);
		return [
			...hanging(
				[span('Requesting permission for: ', BOLD)],
				[span(view.kind === 'edit' ? `Edit ${view.target}` : 'Run command', BOLD)],
				width,
			),
			...questionSubject(view, width, 2, { foreground: AGY.blue }, AGY_DIFF),
			[],
			[span(approval.question)],
			...view.options.map(
				(option, index): DemoLine => [
					span(index === view.selected ? '> ' : '  ', { foreground: AGY.blue }),
					span(option, index === view.selected ? { foreground: AGY.blue } : undefined),
				],
			),
			[],
			truncateDemoLine(
				[span('↑/↓ Navigate · tab Amend · enter Select · esc Cancel', AGY_MUTED)],
				width,
			),
		];
	},
	title: ({ task }) => task ?? 'Antigravity CLI',
	tool: ({ argument, detail, hidden, name, result, running }, width) => [
		...hanging(
			[span('● ', running ? DIM : { foreground: AGY.green })],
			[span(name, BOLD), span(` (${argument})`)],
			width,
		),
		...resultLines([span('  ')], result, width, AGY_MUTED),
		...diffLines(detail, width, 2, AGY_DIFF, hidden),
	],
};

const opencodeLook: DemoAgentLook = {
	background: OPENCODE.background,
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
				[span(`${blocks} `, OPENCODE_PRIMARY), span('Working…', OPENCODE_MUTED)],
				width,
			),
		];
	},
	banner: (width) => [
		[span('opencode', BOLD), span(' v1.0.0', OPENCODE_MUTED)],
		[],
		truncateDemoLine(
			[
				span('/new', OPENCODE_PRIMARY),
				span(' new session   ', OPENCODE_MUTED),
				span('/help', OPENCODE_PRIMARY),
				span(' show help', OPENCODE_MUTED),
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
					[
						span('enter', BOLD),
						span(' send  ', OPENCODE_MUTED),
						span('ctrl+p', BOLD),
						span(' commands', OPENCODE_MUTED),
					],
					[span('Build ', OPENCODE_PRIMARY), span('claude-sonnet-4', OPENCODE_MUTED)],
					width,
				)
			: truncateDemoLine([span(notice, OPENCODE_MUTED)], width),
	],
	input: (view, width) =>
		inputInBox(view, width, [span('┃ ', OPENCODE_PRIMARY), span('> ', BOLD)], {
			foreground: OPENCODE.border,
		}),
	message: (text, width) => wrapDemoLine([span(text)], width),
	note: (text, width) => hanging([span('  ')], [span(text, OPENCODE_MUTED)], width),
	prompt: (text, width) =>
		onBlock(hanging([span('┃ ', OPENCODE_PRIMARY)], [span(text)], width), width, OPENCODE.panel),
	question: (view, width) =>
		box(
			[
				[
					span('△ ', { foreground: OPENCODE.warning }),
					span(
						(view.kind === 'edit'
							? opencodeLook.editApproval(view.target)
							: opencodeLook.commandApproval(view.target)
						).question,
						BOLD,
					),
				],
				...questionSubject(view, Math.max(1, width - 4), 0, BOLD, OPENCODE_DIFF),
				[],
				view.options.flatMap(
					(option, index): DemoLine => [
						span(
							` ${option} `,
							index === view.selected
								? { background: OPENCODE.primary, foreground: OPENCODE.background }
								: OPENCODE_MUTED,
						),
						span('  '),
					],
				),
			],
			width,
			{ foreground: OPENCODE.warning },
		),
	title: ({ state, task }) => `${state === 'working' ? '◑' : '·'} ${task ?? 'opencode'}`,
	tool: ({ argument, detail, hidden, name, result, running }, width) => [
		...hanging(
			[span('→ ', running ? OPENCODE_MUTED : OPENCODE_PRIMARY)],
			[span(name, running ? OPENCODE_MUTED : BOLD), span(` ${argument}`, OPENCODE_MUTED)],
			width,
		),
		...resultLines([span('  ')], result, width, OPENCODE_MUTED),
		...diffLines(detail, width, 2, OPENCODE_DIFF, hidden),
	],
};

const LOOKS: Readonly<Record<DemoAgentLabel, DemoAgentLook>> = {
	agy: agyLook,
	claude: claudeLook,
	codex: codexLook,
	opencode: opencodeLook,
};

export function demoAgentLook(label: DemoAgentLabel): DemoAgentLook {
	return LOOKS[label];
}
