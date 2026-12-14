import {
	demoLineWidth,
	demoTextWidth,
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

/** What a tool call does: read a file, edit or write one, or run a shell command. */
export type DemoToolKind = 'edit' | 'read' | 'run' | 'write';

/** How many lines an edit or a write added and removed, which each CLI reports in its own words. */
export interface DemoToolChange {
	readonly added: number;
	readonly removed: number;
}

/** What stands in a stretch of an Agent's screen, by which each CLI decides where a blank row goes. */
export type DemoAgentPart =
	| 'activity'
	| 'banner'
	| 'composer'
	| 'message'
	| 'note'
	| 'preamble'
	| 'prompt'
	| 'tool'
	| 'turn-end';

/**
 * How a CLI waits on a command that runs for hours: Codex keeps polling it while the turn runs on,
 * Antigravity CLI starts it as a task and ends the turn, and opencode moves it to the background
 * after two minutes and ends the turn; both pick the work up again once it finishes.
 */
type DemoLongWait = 'poll' | 'task' | 'timeout';

export interface DemoToolView {
	/** The file the tool reads or changes, or the command it runs. */
	readonly argument: string;
	/** Whether it waits for the person to approve it, and has not started. */
	readonly asking: boolean;
	/** Whether its command runs on in the background, as {@link DemoLongWait} says each CLI does. */
	readonly background: boolean;
	/** What an edit or a write changed, once it is made. */
	readonly change: DemoToolChange | null;
	readonly detail: readonly DemoDiffLine[];
	/** How long it has run so far, in the story's time. */
	readonly elapsedSeconds: number;
	/** Lines folded away after `detail`, as a CLI shows only the start of a long file it wrote. */
	readonly hidden: number;
	readonly kind: DemoToolKind;
	/** How many lines a read took in. */
	readonly lines: number | null;
	/** What a command printed, all of it; each CLI folds it its own way. */
	readonly result: string | null;
	readonly running: boolean;
}

interface DemoQuestionView {
	/** What the Agent says a command it asks to run does, where its CLI shows that; else null. */
	readonly description: string | null;
	/** The folder the Agent runs in, which a CLI names in a rule it offers to keep. */
	readonly directory: string;
	/** An edit to the file `target`, or the shell command `target`. */
	readonly kind: 'command' | 'edit';
	readonly options: readonly string[];
	readonly preview: readonly DemoDiffLine[];
	readonly selected: number;
	readonly target: string;
}

/** What a CLI may offer never to ask again for: the command prefixes, and the folder it runs in. */
interface DemoCommandRule {
	readonly directory: string;
	readonly prefixes: readonly string[];
}

interface DemoActivityView {
	/** How long the turn has run, in the story's time. */
	readonly elapsedSeconds: number;
	readonly frame: number;
	/** The call that runs now, if one does. */
	readonly tool: DemoToolView | null;
	readonly verb: string;
}

/** A finished turn, which some CLIs close with how long it took. */
interface DemoTurnEndView {
	readonly elapsedSeconds: number;
	/** When it ended, in seconds after midnight. */
	readonly timeOfDay: number;
	/** Counts the turns, which picks the CLI's word for this one in turn. */
	readonly turn: number;
}

/** A command a CLI runs as a task of its own, which goes on after the turn. */
export interface DemoTaskView {
	readonly command: string;
	/** When it started, in seconds after midnight. */
	readonly startedAt: number;
}

interface DemoInputView {
	/** Whether a prompt was sent yet; Claude Code suggests one only before the first. */
	readonly prompted: boolean;
	readonly text: string;
}

interface DemoInputLines {
	readonly cursor: { readonly column: number; readonly row: number };
	readonly lines: readonly DemoLine[];
}

/** What the rows under the composer report. */
interface DemoFooterView {
	/** Where the Agent runs, with the home folder as `~`. */
	readonly directory: string;
	/** The beat of the CLI's animations. */
	readonly frame: number;
	/** What the Agent works on, as its CLI names the session. */
	readonly task: string | null;
	/** Commands it runs as tasks of their own, oldest first. */
	readonly tasks: readonly DemoTaskView[];
	readonly working: boolean;
}

/** What the rows a full-screen CLI keeps at its top report. */
interface DemoTopView {
	readonly frame: number;
	readonly state: DemoAgentReport['state'];
	readonly task: string | null;
}

/** What an Agent's terminal title reports. */
interface DemoTitleView {
	/** The absolute directory the Agent runs in. */
	readonly path: string;
	readonly state: DemoAgentReport['state'];
	readonly task: string | null;
}

/**
 * How one Agent CLI draws itself, as its current release does: its welcome, the person's prompts,
 * its tool calls and replies, its spinner, its approval question, its composer and its footer. Each
 * draws in the provider's own English, as the real programs do.
 */
export interface DemoAgentLook {
	/** The color the CLI paints its whole screen; a CLI that leaves the terminal's own has none. */
	readonly background?: DemoColor | undefined;
	readonly command: string;
	/**
	 * Whether the CLI takes the whole screen, as opencode does: the shell's rows go, its top rows and
	 * its composer stay put, and its transcript fills the rows between.
	 */
	readonly fullScreen?: boolean | undefined;
	/**
	 * Where Orchbee's detection finds the CLI's input area, which `orchbee agent read` stops above.
	 * None for a CLI whose detection names none.
	 */
	readonly inputArea?: DemoInputArea | undefined;
	readonly label: DemoAgentLabel;
	/** How it waits on a command that runs for hours; a CLI the story never has wait so has none. */
	readonly longWait?: DemoLongWait | undefined;
	readonly productName: string;
	readonly verbs: readonly string[];
	activity(view: DemoActivityView, width: number): DemoLine[];
	banner(width: number, directory: string): DemoLine[];
	/** The question and its choices when the Agent asks to run the shell command `command`. */
	commandApproval(command: string, rule: DemoCommandRule): DemoApproval;
	/** The question and its choices when the Agent asks to edit `target`. */
	editApproval(target: string): DemoApproval;
	/** The rows under the composer; a question stands in place of both. */
	footer(view: DemoFooterView, width: number): DemoLine[];
	input(view: DemoInputView, width: number): DemoInputLines;
	message(text: string, width: number): DemoLine[];
	note(text: string, width: number): DemoLine[];
	/** Whether a blank row parts `next` from `above`; one always does in a CLI that says nothing. */
	readonly parted?: ((above: DemoAgentPart, next: DemoAgentPart) => boolean) | undefined;
	prompt(text: string, width: number): DemoLine[];
	question(view: DemoQuestionView, width: number): DemoLine[];
	/** The terminal title, as the CLI sets it. */
	title(view: DemoTitleView): string;
	tool(view: DemoToolView, width: number): DemoLine[];
	/**
	 * A run of tool calls with nothing between them, drawn as one, as a CLI that collapses them does;
	 * a CLI without it draws each call on its own.
	 */
	readonly toolGroup?: ((tools: readonly DemoToolView[], width: number) => DemoLine[]) | undefined;
	/** The rows a full-screen CLI keeps at its top. */
	readonly top?: ((view: DemoTopView, width: number) => DemoLine[]) | undefined;
	/** The line a finished turn ends on; a CLI without one shows nothing. */
	readonly turnEnd?: ((view: DemoTurnEndView, width: number) => DemoLine[]) | undefined;
}

/**
 * A CLI's input area as Orchbee's detection rules for it find one: from the last row `anchor`
 * matches, up through the rows right above it that `above` matches.
 */
interface DemoInputArea {
	readonly above?: RegExp | undefined;
	readonly anchor: RegExp;
}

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
const DIM_BOLD: DemoStyle = { bold: true, dim: true };
/** How Claude Code lists the rules it offers: `a *, b *, and c *`. */
const LIST = new Intl.ListFormat('en', { style: 'long', type: 'conjunction' });
/** Antigravity CLI's spinner. */
const AGY_DOTS = ['⣾', '⣽', '⣻', '⢿', '⡿', '⣟', '⣯', '⣷'] as const;
/** The spinner opencode shows on a busy session's tab and in a running command's block. */
const BRAILLE_DOTS = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'] as const;
const CLAUDE_STARS = ['·', '✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳', '✢'] as const;

function scheme(light: number, dark: number): DemoSchemeColor {
	return { dark, light };
}

/** Claude Code's light and dark themes, of which the person picked the one that suits the terminal. */
const CLAUDE = {
	brand: 0xd7_77_57,
	/** The black of the mascot's eyes. */
	clawdBackground: 0x00_00_00,
	diffAdded: scheme(0x69_db_7c, 0x22_5c_2b),
	diffRemoved: scheme(0xff_a8_b4, 0x7a_29_36),
	/** The prompt marker of a message the person sent. */
	inactive: scheme(0x66_66_66, 0x99_99_99),
	permission: scheme(0x57_69_f7, 0xb1_b9_f9),
	promptBorder: scheme(0x8a_8a_8a, 0x88_88_88),
	success: scheme(0x2c_7a_39, 0x4e_ba_65),
	userMessage: scheme(0xf0_f0_f0, 0x37_37_37),
} as const;
const CLAUDE_VERSION = '2.1.337';
const CLAUDE_DIFF: Readonly<Record<DemoDiffLine['sign'], DemoStyle>> = {
	' ': {},
	'+': { background: CLAUDE.diffAdded },
	'-': { background: CLAUDE.diffRemoved },
};
/** How Claude Code names a file call that waits to be approved. */
const CLAUDE_ASKED: Readonly<Record<DemoToolKind, string>> = {
	edit: 'Update',
	read: 'Read',
	run: 'Bash',
	write: 'Write',
};
/** The words it closes a turn with, one after another: `✻ Crunched for 5s`. */
const CLAUDE_TURN_VERBS = [
	'Crunched',
	'Churned',
	'Cooked',
	'Baked',
	'Brewed',
	'Cogitated',
	'Sautéed',
	'Worked',
] as const;

/** Codex keeps to the terminal's palette, and tints the person's messages against its background. */
const CODEX_TINT: DemoColor = { shade: 0.1 };
const CODEX_VERSION = '0.174.0';
/** How many lines of a command's output Codex shows before it counts the rest. */
const CODEX_OUTPUT_LINES = 3;
/** The default model of Codex's catalog, with the reasoning effort it shows when none is set. */
const CODEX_MODEL = 'GPT-6.2-Sol default';
const CODEX_DIFF: DemoDiffLook = {
	lines: { ' ': DIM, '+': { foreground: 'green' }, '-': { foreground: 'red' } },
	number: DIM,
	toEdge: false,
};

/**
 * Antigravity CLI's colors, light or dark by the background it finds: the dark ones as its own
 * recordings show them.
 */
const AGY = {
	addedBackground: scheme(0xe6_f4_ea, 0x0d_2e_16),
	blue: scheme(0x1a_73_e8, 0x82_a1_f1),
	gold: scheme(0xb0_60_00, 0xd8_b1_73),
	green: scheme(0x18_80_38, 0xa8_cd_76),
	muted: scheme(0x5f_63_68, 0x6b_6f_86),
	red: scheme(0xc5_22_1f, 0xf2_8b_82),
	removedBackground: scheme(0xfc_e8_e6, 0x3c_00_00),
	rule: scheme(0xda_dc_e0, 0x42_48_66),
	/** The model and the folder beside the logo. */
	subtle: scheme(0x9a_a0_a6, 0x42_48_66),
} as const;
const AGY_VERSION = '1.5.25';
/** The model Google's own recording of Antigravity CLI shows, the only one its material names. */
const AGY_MODEL = 'Gemini 4 Carbon';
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
/** The colors of Antigravity CLI's logo, a pixel arch two pixels to a cell, by their letters below. */
const AGY_LOGO_COLORS: Readonly<Record<string, number>> = {
	a: 0xe6_97_46,
	b: 0xdc_7b_4a,
	c: 0xd2_b1_4d,
	d: 0xe5_76_46,
	e: 0xd9_65_4e,
	f: 0x96_c3_5f,
	g: 0xb8_b5_5e,
	h: 0xdb_99_55,
	i: 0xe2_85_48,
	j: 0x87_b0_68,
	k: 0xc1_91_51,
	l: 0xcf_59_64,
	m: 0x84_c0_68,
	n: 0x6f_ae_8b,
	o: 0x7f_8b_a8,
	p: 0x72_76_b0,
	q: 0x6e_72_cc,
	r: 0x8c_65_aa,
	s: 0x93_5e_94,
	t: 0x73_92_d9,
	u: 0x5e_80_da,
	v: 0x80_c3_96,
	w: 0x6e_a8_a8,
	x: 0x56_80_ea,
	y: 0x7a_b7_e1,
	z: 0x7a_a5_c8,
	A: 0x4e_84_f3,
	B: 0x66_79_d3,
	C: 0x78_b4_f0,
};
/** The logo's pixels, a row of twelve to a string; `.` is none. */
const AGY_LOGO = [
	'.....ab.....',
	'....cade....',
	'...fghide...',
	'...fjkbel...',
	'..mmnopqrs..',
	'..fnt..uqr..',
	'..vw....xq..',
	'.vyz....AxB.',
	'.vC......Ax.',
	'CC........AA',
] as const;

/** opencode's own theme, light or dark by the background it finds, over the screen it paints. */
const OPENCODE = {
	/** The color of the agent that answers, Build. */
	agent: scheme(0x7b_5b_b6, 0x5c_9c_f5),
	background: scheme(0xff_ff_ff, 0x0a_0a_0a),
	diffAdded: scheme(0x4d_b3_80, 0xb8_db_87),
	diffAddedBackground: scheme(0xd5_e5_d5, 0x20_30_3b),
	diffAddedNumber: scheme(0xc5_d5_c5, 0x1b_2b_34),
	diffNumber: scheme(0x59_59_59, 0x80_80_80),
	diffRemoved: scheme(0xf5_2a_65, 0xe2_6a_75),
	diffRemovedBackground: scheme(0xf7_d8_db, 0x37_22_2c),
	diffRemovedNumber: scheme(0xe7_c8_cb, 0x2d_1f_26),
	element: scheme(0xf5_f5_f5, 0x1e_1e_1e),
	muted: scheme(0x8a_8a_8a, 0x80_80_80),
	panel: scheme(0xfa_fa_fa, 0x14_14_14),
	primary: scheme(0x3b_7d_d8, 0xfa_b2_83),
	text: scheme(0x1a_1a_1a, 0xee_ee_ee),
	warning: scheme(0xd6_8c_27, 0xf5_a7_42),
} as const;
/** opencode runs the model the person picks; this person picks Claude's, as Claude Code runs. */
const OPENCODE_MODEL = 'Claude Opus 5.5 · Anthropic';
const OPENCODE_MUTED: DemoStyle = { foreground: OPENCODE.muted };
const OPENCODE_TEXT: DemoStyle = { foreground: OPENCODE.text };
/** The columns a session's tab takes in opencode's tab row. */
const OPENCODE_TAB = 32;
/** How many rows opencode gives a shell call's command and output before it folds them. */
const OPENCODE_SHELL_LINES = 10;
/** Where opencode's blocks start their text: a margin, the bar and two columns of padding. */
const OPENCODE_INDENT = 5;

function frameOf(frames: readonly string[], frame: number): string {
	return frames[frame % frames.length] ?? frames[0] ?? ' ';
}

/**
 * A turn's running time as the CLIs count it: seconds, then minutes and seconds, then hours,
 * minutes and seconds; Codex writes every unit after the first with two digits.
 */
function elapsed(seconds: number, padded = false): string {
	const pad = (value: number): string => (padded ? String(value).padStart(2, '0') : String(value));
	if (seconds < 60) return `${seconds}s`;
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return `${minutes}m ${pad(seconds % 60)}s`;
	return `${Math.floor(minutes / 60)}h ${pad(minutes % 60)}m ${pad(seconds % 60)}s`;
}

/** A time of day on a 24-hour clock, as `21:41`, or with its seconds, as `03:27:30`. */
function dayTime(seconds: number, withSeconds = false): string {
	const pad = (value: number): string => String(value).padStart(2, '0');
	const time = `${pad(Math.floor(seconds / 3_600) % 24)}:${pad(Math.floor(seconds / 60) % 60)}`;
	return withSeconds ? `${time}:${pad(seconds % 60)}` : time;
}

/** The last part of a path. */
function baseName(path: string): string {
	const trimmed = path.replace(/\/+$/u, '');
	const name = trimmed.slice(trimmed.lastIndexOf('/') + 1);
	return name === '' ? trimmed : name;
}

/** Wraps `body` after `lead`, with every later row indented under the body's first character. */
function hanging(lead: DemoLine, body: DemoLine, width: number): DemoLine[] {
	const indent = demoLineWidth(lead);
	return wrapDemoLine([...lead, ...body], width, indent);
}

/** Where the cursor stands after `typed` cells wrapped to `width`, later rows indented by `indent`. */
function cursorAfter(
	typed: number,
	width: number,
	indent: number,
): { column: number; row: number } {
	const first = Math.max(1, width);
	if (typed < first) return { column: typed, row: 0 };
	const room = Math.max(1, first - indent);
	const rest = typed - first;
	return { column: indent + (rest % room), row: 1 + Math.floor(rest / room) };
}

/** `row` over `background` wherever its own pieces set none. */
function paint(row: DemoLine, background: DemoColor): DemoLine {
	return row.map((piece) =>
		span(piece.text, { ...piece.style, background: piece.style?.background ?? background }),
	);
}

/** Rows on a block of `background` that runs to the screen's edge, as a CLI sets a message off. */
function onBlock(rows: readonly DemoLine[], width: number, background: DemoColor): DemoLine[] {
	return rows.map((row) => padDemoLine(paint(row, background), width, { background }));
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

/** Places `left` and `right` on one row, `right` flush with the edge while both fit. */
function spread(left: DemoLine, right: DemoLine, width: number): DemoLine {
	const gap = width - demoLineWidth(left) - demoLineWidth(right);
	return gap < 2 ? truncateDemoLine(left, width) : [...left, span(' '.repeat(gap)), ...right];
}

/** Claude Code's numbered lines of an edit it asks to make: each change tinted to the edge. */
function claudeLines(detail: readonly DemoDiffLine[], width: number, indent: number): DemoLine[] {
	const digits = String(Math.max(0, ...detail.map((line) => line.line))).length;
	return detail.map((line): DemoLine => {
		const number = span(`${' '.repeat(indent)}${String(line.line).padStart(digits)} `, DIM);
		const style = CLAUDE_DIFF[line.sign];
		const row = truncateDemoLine([number, span(`${line.sign}${line.text}`, style)], width);
		return line.sign === ' ' ? row : padDemoLine(row, width, style);
	});
}

/** What a command's output says git did: the commit it made, the branch it pushed, the PR it opened. */
function claudeGit(result: string | null): {
	readonly commit: string | null;
	readonly pr: string | null;
	readonly push: string | null;
} {
	const text = result ?? '';
	return {
		commit: /^\[\S+ ([\da-f]{7,40})\]/mu.exec(text)?.[1] ?? null,
		pr: /\/pull\/(\d+)\s*$/mu.exec(text)?.[1] ?? null,
		push: /^branch '([^']+)' set up to track/mu.exec(text)?.[1] ?? null,
	};
}

/**
 * What a run of Claude Code's tool calls did, or is doing while it runs: what they edited, what git
 * did, what they read and how many shell commands ran, each count in bold; dim once the run ended.
 */
function claudeParts(tools: readonly DemoToolView[], active: boolean): DemoLine {
	const style: DemoStyle = active ? {} : DIM;
	const bold: DemoStyle = active ? BOLD : DIM_BOLD;
	const parts: DemoLine[] = [];
	const counted = (verb: string, count: number, one: string, many: string): DemoLine => [
		span(`${verb} `, style),
		span(String(count), bold),
		span(` ${count === 1 ? one : many}`, style),
	];
	const edits = tools.filter((tool) => tool.kind === 'edit' || tool.kind === 'write');
	if (edits.length > 0) {
		const added = edits.reduce((total, tool) => total + (tool.change?.added ?? 0), 0);
		const removed = edits.reduce((total, tool) => total + (tool.change?.removed ?? 0), 0);
		const files = new Set(edits.map((tool) => tool.argument)).size;
		parts.push([
			...counted(active ? 'editing' : 'edited', files, 'file', 'files'),
			...(added > 0 ? [span(` +${added}`, style)] : []),
			...(removed > 0 ? [span(` -${removed}`, style)] : []),
		]);
	}
	const runs = tools.filter((tool) => tool.kind === 'run');
	const git = runs.map((tool) => claudeGit(tool.result));
	for (const { commit } of git) {
		if (commit !== null) parts.push([span('committed ', style), span(commit, bold)]);
	}
	for (const { push } of git) {
		if (push !== null) parts.push([span('pushed to ', style), span(push, bold)]);
	}
	for (const { pr } of git) {
		if (pr !== null) parts.push([span('created PR ', style), span(`#${pr}`, bold)]);
	}
	const reads = tools.filter((tool) => tool.kind === 'read').length;
	if (reads > 0) parts.push(counted(active ? 'reading' : 'read', reads, 'file', 'files'));
	// A command that committed, pushed or opened a PR counts as that, not as a shell command.
	const ran = git.filter((done) => done.commit === null && done.push === null && done.pr === null);
	if (ran.length > 0) {
		parts.push(counted(active ? 'running' : 'ran', ran.length, 'shell command', 'shell commands'));
	}
	const row = parts.flatMap((part, index) => (index === 0 ? part : [span(', ', style), ...part]));
	const [first, ...rest] = row;
	if (first === undefined) return [];
	return [span(first.text.charAt(0).toUpperCase() + first.text.slice(1), first.style), ...rest];
}

/**
 * A run of Claude Code's tool calls while one runs: a dim bullet, what the run is doing, how long
 * the call has run once that passes two seconds, and under it the command a shell call runs, with
 * its own time. An edit waiting to be approved shows as the call it is.
 */
function claudeActive(
	tools: readonly DemoToolView[],
	call: DemoToolView,
	width: number,
): DemoLine[] {
	const bullet = span('⏺ ', DIM);
	if (call.asking && call.kind !== 'run') {
		return hanging(
			[bullet],
			[span(CLAUDE_ASKED[call.kind], BOLD), span(`(${call.argument})`)],
			width,
		);
	}
	const timed = !call.asking && call.elapsedSeconds >= 2;
	const rows = hanging(
		[bullet],
		[
			...claudeParts(tools, true),
			...(timed ? [span(` · ${elapsed(call.elapsedSeconds)}`, DIM)] : []),
			span('…'),
		],
		width,
	);
	if (call.kind === 'run') {
		const time = timed ? ` (${elapsed(call.elapsedSeconds)})` : '';
		rows.push(
			...wrapDemoLine([span('  ⎿  ', DIM), span(`$ ${call.argument}${time}`, DIM)], width, 5),
		);
	}
	return rows;
}

/** A run of Claude Code's tool calls: one row once it ended, with no bullet. */
function claudeGroup(tools: readonly DemoToolView[], width: number): DemoLine[] {
	const call = tools.find((tool) => tool.running || tool.asking);
	return call === undefined
		? wrapDemoLine([span('  '), ...claudeParts(tools, false)], width, 2)
		: claudeActive(tools, call, width);
}

/** A time of day as Claude Code writes it: hours on a twelve-hour clock, minutes, AM or PM. */
function twelveHourTime(seconds: number): string {
	const minutes = Math.floor(seconds / 60);
	const hours = Math.floor(minutes / 60) % 24;
	const minute = String(minutes % 60).padStart(2, '0');
	return `${hours % 12 === 0 ? 12 : hours % 12}:${minute} ${hours < 12 ? 'AM' : 'PM'}`;
}

/**
 * Claude Code in its default interface, which takes the whole screen: the transcript scrolls above
 * a composer that stays at the bottom, and each run of tool calls folds into one row.
 */
const claudeLook: DemoAgentLook = {
	command: 'claude',
	fullScreen: true,
	label: 'claude',
	productName: 'Claude Code',
	verbs: ['Cogitating', 'Pondering', 'Brewing', 'Noodling', 'Churning', 'Synthesizing'],
	activity: ({ elapsedSeconds, frame, verb }, width) => [
		truncateDemoLine(
			[
				span(`${frameOf(CLAUDE_STARS, frame)} `, { foreground: CLAUDE.brand }),
				span(`${verb}… `, { foreground: CLAUDE.brand }),
				span(`(${elapsed(elapsedSeconds)} · thinking)`, DIM),
			],
			width,
		),
	],
	// The mascot, then the version, the model and plan, and the folder beside it.
	banner: (width, directory) => {
		const body: DemoStyle = { foreground: CLAUDE.brand };
		const eyes: DemoStyle = { background: CLAUDE.clawdBackground, foreground: CLAUDE.brand };
		const mascot: readonly DemoLine[] = [
			[span(' ▐', body), span('▛███▛█', eyes)],
			[span('▝▜', body), span('█████', eyes), span('█▀', body)],
			[span(' ▝▝   ▝▝ ', body)],
		];
		const text: readonly DemoLine[] = [
			[span('Claude Code', BOLD), span(` v${CLAUDE_VERSION}`, DIM)],
			[span('Opus 5.5 · Claude Max', DIM)],
			[span(directory, DIM)],
		];
		return [
			[],
			...mascot.map((row, index) =>
				truncateDemoLine([...padDemoLine(row, 11), ...(text[index] ?? [])], width),
			),
		];
	},
	// One prefix is offered as a rule of its own; several, as rules for the folder it runs in.
	commandApproval: (command, { directory, prefixes }) => {
		const [only = command.split(' ')[0] ?? command] = prefixes;
		return {
			options: [
				'Yes',
				prefixes.length > 1
					? `Yes, and don't ask again for ${LIST.format(prefixes.map((prefix) => `${prefix} *`))} commands in ${directory}`
					: `Yes, and don’t ask again for: ${only} *`,
				'Yes, and switch to auto mode · auto mode handles these prompts for you',
				'No',
			],
			question: 'Do you want to proceed?',
		};
	},
	editApproval: (target) => ({
		options: [
			'Yes',
			'Yes, and switch to accept edits (auto-approve file edits and common file commands) for this session (shift+tab)',
			'No',
		],
		question: `Do you want to make this edit to ${baseName(target)}?`,
	}),
	footer: ({ working }, width) => [
		truncateDemoLine(
			[span(`  ⏸ manual mode on${working ? ' · esc to interrupt' : ''}`, DIM)],
			width,
		),
	],
	// Between two rules; before the first prompt it suggests one.
	input: ({ prompted, text }, width) => {
		const rule: DemoLine = [
			span('─'.repeat(Math.max(0, width)), { foreground: CLAUDE.promptBorder }),
		];
		const typed = text.length > 0;
		const hint = prompted ? '' : 'Try "write a test for <filepath>"';
		const line: DemoLine = [span('❯ '), typed ? span(text) : span(hint, DIM)];
		const cursor = cursorAfter(2 + (typed ? demoTextWidth(text) : 0), width, 2);
		return {
			cursor: { column: cursor.column, row: 1 + cursor.row },
			lines: [rule, ...wrapDemoLine(line, width, 2), rule],
		};
	},
	message: (text, width) => hanging([span('⏺ ')], [span(text)], width),
	note: (text, width) => hanging([span('  ⎿  ', DIM)], [span(text, DIM)], width),
	prompt: (text, width) =>
		onBlock(
			hanging([span('❯ ', { foreground: CLAUDE.inactive })], [span(text)], width),
			width,
			CLAUDE.userMessage,
		),
	question: (view, width) => {
		const { description, directory, kind, options, selected, target } = view;
		const accent: DemoStyle = { foreground: CLAUDE.permission };
		const dashed: DemoLine = [span('╌'.repeat(Math.max(0, width)), DIM)];
		const rows: DemoLine[] = [
			[span('─'.repeat(Math.max(0, width)), accent)],
			[span(kind === 'edit' ? ' Edit file' : ' Bash command', { ...accent, bold: true })],
		];
		if (kind === 'edit') {
			rows.push(truncateDemoLine([span(` ${target}`)], width), dashed);
			rows.push(...claudeLines(view.preview, width, 1));
		} else {
			rows.push(
				...wrapDemoLine(
					[
						span(
							' Tip: auto mode handles these prompts for you — choose "switch to auto mode" below',
							DIM,
						),
					],
					width,
					1,
				),
				...(description === null ? [] : wrapDemoLine([span(` ${description}`)], width, 1)),
				dashed,
			);
			// A command that takes more than one row stands behind a bar.
			rows.push(
				...(demoTextWidth(target) < width
					? [[span(` ${target}`)]]
					: wrapDemoLine([span(target)], Math.max(1, width - 3)).map((row) => [
							span(' │ ', DIM),
							...row,
						])),
			);
		}
		const question =
			kind === 'edit'
				? `Do you want to make this edit to ${baseName(target)}?`
				: 'Do you want to proceed?';
		rows.push(dashed, [span(` ${question}`)]);
		// A rule kept for the folder a command runs in names that folder in bold.
		const folder = ` in ${directory}`;
		for (const [index, option] of options.entries()) {
			const style = index === selected ? accent : {};
			const body = option.endsWith(folder)
				? [
						span(option.slice(0, option.length - directory.length), style),
						span(directory, { ...style, bold: true }),
					]
				: [span(option, style)];
			rows.push(
				...hanging(
					[span(index === selected ? ' ❯ ' : '   ', accent), span(`${index + 1}. `, style)],
					body,
					width,
				),
			);
		}
		rows.push([], [span(' Esc to cancel · Tab to amend', DIM)]);
		return rows;
	},
	title: ({ state, task }) => `${state === 'working' ? '◐' : '✳'} ${task ?? 'Claude Code'}`,
	tool: (view, width) => claudeGroup([view], width),
	toolGroup: claudeGroup,
	turnEnd: ({ elapsedSeconds, timeOfDay, turn }, width) => [
		truncateDemoLine(
			[
				span('✻ ', { foreground: CLAUDE.brand }),
				span(
					`${CLAUDE_TURN_VERBS[turn % CLAUDE_TURN_VERBS.length] ?? 'Worked'} for ${elapsed(elapsedSeconds)} · done ${twelveHourTime(timeOfDay)}`,
					DIM,
				),
			],
			width,
		),
	],
};

/**
 * A command as Codex shows it: its start on the row of `lead`, then at most two more rows behind a
 * bar, and then how many rows it left out.
 */
function codexCommand(lead: DemoLine, command: string, width: number): DemoLine[] {
	const bar = span('  │ ', DIM);
	// Each later row starts with the indent the wrap gives it, which the bar takes the place of.
	const [first = [], ...rest] = wrapDemoLine([...lead, span(` ${command}`)], width, 4);
	const shown = rest.slice(0, 2).map((row): DemoLine => [bar, ...row.slice(1)]);
	if (rest.length > 2) shown.push([bar, span(`… +${rest.length - 2} lines`, DIM)]);
	return [first, ...shown];
}

/** The `+added -removed` Codex writes after an edited file, green and red. */
function codexChange(change: DemoToolChange | null): DemoLine {
	if (change === null) return [];
	return [
		span(' ('),
		span(`+${change.added}`, { foreground: 'green' }),
		span(' '),
		span(`-${change.removed}`, { foreground: 'red' }),
		span(')'),
	];
}

/**
 * The output Codex shows under a command it ran: its first three lines, each cut to one row, then
 * how many more there are.
 */
function codexOutput(result: string | null, width: number): DemoLine[] {
	if (result === null || result.trim() === '') {
		return [truncateDemoLine([span('  └ ', DIM), span('(no output)', DIM)], width)];
	}
	const lines = result.replace(/\n+$/u, '').split('\n');
	const rows = lines
		.slice(0, CODEX_OUTPUT_LINES)
		.map((line, index) =>
			truncateDemoLine([span(index === 0 ? '  └ ' : '    ', DIM), span(line, DIM)], width),
		);
	const more = lines.length - CODEX_OUTPUT_LINES;
	if (more > 0) {
		rows.push(truncateDemoLine([span(`    + ${more} lines (ctrl+t to expand)`, DIM)], width));
	}
	return rows;
}

const codexLook: DemoAgentLook = {
	command: 'codex',
	label: 'codex',
	longWait: 'poll',
	productName: 'Codex',
	verbs: ['Working'],
	// While it polls a command that runs on, it says so, with the command below.
	activity: ({ elapsedSeconds, frame, tool }, width) => {
		const bullet = span('• ', frame % 2 === 0 ? undefined : DIM);
		const timer = span(` (${elapsed(elapsedSeconds, true)} • esc to interrupt)`, DIM);
		if (tool?.background !== true) {
			return [truncateDemoLine([bullet, span('Working', BOLD), timer], width)];
		}
		return [
			truncateDemoLine(
				[
					bullet,
					span('Waiting for background terminal', BOLD),
					timer,
					span(' · 1 background terminal running · /ps to view · /stop to close', DIM),
				],
				width,
			),
			truncateDemoLine([span('  └ ', DIM), span(tool.argument, DIM)], width),
		];
	},
	banner: (width, directory) => [
		[],
		truncateDemoLine(
			[span('  >_ '), span('OpenAI Codex', BOLD), span(` (v${CODEX_VERSION})`, DIM)],
			width,
		),
		truncateDemoLine([span('     '), span(directory, DIM)], width),
	],
	commandApproval: (command) => ({
		options: [
			'Yes, proceed (y)',
			`Yes, and don't ask again for commands that start with \`${command}\` (p)`,
			'No, and tell Codex what to do differently (esc)',
		],
		question: 'Would you like to run the following command?',
	}),
	editApproval: () => ({
		options: [
			'Yes, proceed (y)',
			"Yes, and don't ask again for these files (a)",
			'No, and tell Codex what to do differently (esc)',
		],
		question: 'Would you like to make the following edits?',
	}),
	footer: ({ directory, task }, width) => [
		truncateDemoLine(
			[span(`  ${[CODEX_MODEL, directory, ...(task === null ? [] : [task])].join(' · ')}`, DIM)],
			width,
		),
		truncateDemoLine([span('  ? for shortcuts', DIM)], width),
	],
	// The composer stands on a tinted block, a row taller than its text above and below.
	input: ({ text }, width) => {
		const typed = text.length > 0;
		const line: DemoLine = [
			span('› ', BOLD),
			typed ? span(text) : span('Ask Codex to do anything', DIM),
		];
		const cursor = cursorAfter(2 + (typed ? demoTextWidth(text) : 0), width, 2);
		return {
			cursor: { column: cursor.column, row: 1 + cursor.row },
			lines: onBlock([[], ...wrapDemoLine(line, width, 2), []], width, CODEX_TINT),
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
	question: (view, width) => {
		const approval =
			view.kind === 'edit'
				? codexLook.editApproval(view.target)
				: codexLook.commandApproval(view.target, { directory: view.directory, prefixes: [] });
		const rows: DemoLine[] = [
			[],
			[],
			...wrapDemoLine([span(`  ${approval.question}`, BOLD)], width, 2),
			[],
			...(view.kind === 'edit'
				? hanging([span('  Destination: ')], [span(view.target)], width)
				: hanging([span('  $ ')], [span(view.target)], width)),
			[],
			[],
		];
		for (const [index, option] of view.options.entries()) {
			const chosen = index === view.selected;
			const style: DemoStyle = chosen ? { foreground: 'cyan' } : {};
			rows.push(
				...hanging(
					[span(chosen ? '› ' : '  ', style), span(`${index + 1}. `, style)],
					[span(option, style)],
					width,
				),
			);
		}
		rows.push([], [span('  Press enter to confirm or esc to cancel', DIM)]);
		return rows;
	},
	// Its spinner, the thread's title and the project, or that an approval waits.
	title: ({ path, state, task }) => {
		const project = baseName(path);
		if (state === 'blocked') return `[ ! ] Action Required | ${project}`;
		const named = task === null ? project : `${task} | ${project}`;
		return state === 'working' ? `${BRAILLE_DOTS[0]} ${named}` : named;
	},
	tool: ({ argument, change, detail, hidden, kind, result, running }, width) => {
		const bullet = span('• ', running ? DIM : { bold: true, foreground: 'green' });
		switch (kind) {
			case 'read':
				return [
					[bullet, span(running ? 'Exploring' : 'Explored', BOLD)],
					...hanging(
						[span('  └ ', DIM)],
						[span('Read ', { foreground: 'cyan' }), span(baseName(argument))],
						width,
					),
				];
			case 'run':
				return [
					...codexCommand([bullet, span(running ? 'Running' : 'Ran', BOLD)], argument, width),
					...(running ? [] : codexOutput(result, width)),
				];
			case 'edit':
			case 'write':
				return [
					...hanging(
						[bullet],
						[
							span(kind === 'edit' ? 'Edited' : 'Added', BOLD),
							span(` ${argument}`),
							...(running ? [] : codexChange(change)),
						],
						width,
					),
					...(running ? [] : diffLines(detail, width, 4, CODEX_DIFF, hidden)),
				];
		}
	},
	turnEnd: ({ elapsedSeconds, timeOfDay }, width) => [
		truncateDemoLine(
			[span(`  Worked for ${elapsed(elapsedSeconds, true)} • ${dayTime(timeOfDay)}`, DIM)],
			width,
		),
	],
};

/** Antigravity CLI's logo, two pixels to a cell with half blocks, as its welcome draws it. */
function agyLogo(): DemoLine[] {
	const rows: DemoLine[] = [];
	for (let top = 0; top < AGY_LOGO.length; top += 2) {
		const upper = AGY_LOGO[top] ?? '';
		const lower = AGY_LOGO[top + 1] ?? '';
		const row: DemoLine = [...upper].map((letter, column) => {
			const above = AGY_LOGO_COLORS[letter];
			const below = AGY_LOGO_COLORS[lower[column] ?? '.'];
			if (above === undefined)
				return below === undefined ? span(' ') : span('▄', { foreground: below });
			return below === undefined
				? span('▀', { foreground: above })
				: span('▀', { background: below, foreground: above });
		});
		rows.push(row);
	}
	return rows;
}

/**
 * One of Antigravity CLI's tool rows: the bullet, the verb, then what it did, its argument cut
 * short to keep the row on one line.
 */
function agyToolRow(
	verb: string,
	count: string,
	argument: string,
	suffix: string,
	running: boolean,
	width: number,
): DemoLine {
	const fixed = demoTextWidth(`● ${verb} ${count}()${suffix}`);
	const room = width - fixed;
	const shown =
		demoTextWidth(argument) <= room
			? argument
			: `${[...argument].slice(0, Math.max(0, room - 3)).join('')}...`;
	return truncateDemoLine(
		[
			span('● ', { foreground: running ? AGY.muted : AGY.green }),
			span(verb, { bold: true, foreground: AGY.gold }),
			span(` ${count}(${shown})`),
			span(suffix, AGY_MUTED),
		],
		width,
	);
}

/**
 * Antigravity CLI's footer: its key hint, then its mode, model and effort flush right, with how many
 * tasks run on once any does.
 */
function agyFooter(working: boolean, width: number, tasks = 0): DemoLine {
	return spread(
		[span(working ? 'esc to cancel' : '? for shortcuts', AGY_MUTED)],
		[
			span('auto', { foreground: AGY.gold }),
			span(` · ${AGY_MODEL} · high${tasks > 0 ? ` · ${tasks} task(s) · /tasks` : ''}`, AGY_MUTED),
		],
		width,
	);
}

const agyLook: DemoAgentLook = {
	command: 'agy',
	// The composer's `>` row and the rule over it.
	inputArea: { above: /^\s*─{8,}/u, anchor: /^\s*>(\s|$)/u },
	label: 'agy',
	longWait: 'task',
	productName: 'Antigravity CLI',
	verbs: ['Generating'],
	// While a command runs, it counts the command's seconds.
	activity: ({ frame, tool, verb }, width) => [
		truncateDemoLine(
			[
				span(`${frameOf(AGY_DOTS, frame)}  `),
				span(
					tool?.kind === 'run'
						? `Running command... ${elapsed(tool.elapsedSeconds)}`
						: `${verb}...`,
					AGY_MUTED,
				),
			],
			width,
		),
	],
	// The logo with the version, the model and the folder beside it, then a short rule.
	banner: (width, directory) => {
		const text: readonly DemoLine[] = [
			[span(`Antigravity CLI ${AGY_VERSION}`, { bold: true, foreground: AGY.blue })],
			[span(`${AGY_MODEL} (High)`, { foreground: AGY.subtle })],
			[span(directory, { foreground: AGY.subtle })],
		];
		return [
			[],
			...agyLogo().map((row, index) => {
				const beside = text[index];
				return truncateDemoLine(
					[span('  '), ...row, ...(beside === undefined ? [] : [span('    '), ...beside])],
					width,
				);
			}),
			[],
			[span('─'.repeat(Math.max(0, Math.min(60, width))), { foreground: AGY.rule })],
		];
	},
	commandApproval: () => ({
		options: ['Yes', "Yes, and don't ask again for this command", 'No'],
		question: 'Do you want to proceed?',
	}),
	editApproval: () => ({
		options: ['Yes', "Yes, and don't ask again for this file", 'No'],
		question: 'Do you want to proceed?',
	}),
	// Under the composer, a row for each task that runs on, closed by another rule.
	footer: ({ tasks, working }, width) => [
		...tasks.map((task) =>
			truncateDemoLine(
				[span(`  ● [${dayTime(task.startedAt, true)}] ${task.command} running`)],
				width,
			),
		),
		...(tasks.length > 0 ? [[span('─'.repeat(Math.max(0, width)), { foreground: AGY.rule })]] : []),
		agyFooter(working, width, tasks.length),
	],
	// The `>` between two rules.
	input: ({ text }, width) => {
		const rule: DemoLine = [span('─'.repeat(Math.max(0, width)), { foreground: AGY.rule })];
		const cursor = cursorAfter(2 + demoTextWidth(text), width, 2);
		return {
			cursor: { column: cursor.column, row: 1 + cursor.row },
			lines: [rule, ...wrapDemoLine([span('> '), span(text)], width, 2), rule],
		};
	},
	message: (text, width) => hanging([span('  ')], [span(text)], width),
	note: (text, width) => hanging([span('  └ ', AGY_MUTED)], [span(text, AGY_MUTED)], width),
	// Its rows follow one another closely: tool rows, the spinner and the composer stand together.
	parted: (above, next) =>
		!(
			above === 'banner' ||
			next === 'activity' ||
			(above === 'activity' && next === 'composer') ||
			(above === 'tool' && next === 'tool')
		),
	prompt: (text, width) => {
		const style: DemoStyle = { bold: true, foreground: AGY.blue };
		return hanging([span('> ', style)], [span(text, style)], width);
	},
	// The question stands in the composer's place, above the footer.
	question: (view, width) => {
		const approval =
			view.kind === 'edit'
				? agyLook.editApproval(view.target)
				: agyLook.commandApproval(view.target, { directory: view.directory, prefixes: [] });
		return [
			...hanging(
				[span('Requesting permission for: ', BOLD)],
				[span(view.kind === 'edit' ? `Edit ${view.target}` : 'Run command', BOLD)],
				width,
			),
			...(view.kind === 'edit'
				? diffLines(view.preview, width, 2, AGY_DIFF)
				: hanging([span('  ')], [span(view.target, { foreground: AGY.blue })], width)),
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
				[span('  ↑/↓ Navigate · tab Amend · enter Select · esc Cancel', AGY_MUTED)],
				width,
			),
			agyFooter(true, width),
		];
	},
	// It sets no title of its own, so the terminal keeps the shell's, which names the command.
	title: () => 'agy',
	tool: ({ argument, background, kind, running }, width) => {
		switch (kind) {
			case 'run': {
				// A command it started as a task: a hollow bullet, and that the task started.
				if (background) {
					const [, ...row] = agyToolRow(
						'Running',
						'',
						argument,
						' (ctrl+o to expand)',
						true,
						width,
					);
					return [[span('○ ', AGY_MUTED), ...row], [span('  started', AGY_MUTED)]];
				}
				return [
					running
						? agyToolRow('Running', '', argument, ' (ctrl+o to expand)', true, width)
						: agyToolRow('Ran', '1 command ', argument, '', false, width),
				];
			}
			case 'read':
				return [agyToolRow('Explored', '1 file ', baseName(argument), '', running, width)];
			case 'edit':
			case 'write':
				return [agyToolRow('Edited', '1 file ', baseName(argument), '', running, width)];
		}
	},
};

/** The parts of one of opencode's blocks: its bar, the bar's background and its own. */
interface OpencodeBlock {
	readonly background: DemoColor;
	readonly bar: DemoColor;
	readonly barBackground: DemoColor;
}

/** The block of a tool call, whose bar takes the screen's color and so shows only as a gap. */
const OPENCODE_TOOL_BLOCK: OpencodeBlock = {
	background: OPENCODE.panel,
	bar: OPENCODE.background,
	barBackground: OPENCODE.panel,
};

/** The width opencode's blocks leave their text: the screen less the bar, padding and margins. */
function opencodeInner(width: number): number {
	return Math.max(1, width - OPENCODE_INDENT - 2);
}

/** One row of one of opencode's blocks: a margin, the bar, padding, then `content` to the margin. */
function opencodeRow(content: DemoLine, width: number, block: OpencodeBlock): DemoLine {
	const inside = Math.max(0, width - OPENCODE_INDENT);
	return [
		span('  '),
		span('┃', { background: block.barBackground, foreground: block.bar }),
		...padDemoLine(
			paint(truncateDemoLine([span('  '), ...content], inside), block.background),
			inside,
			{ background: block.background },
		),
		span('  '),
	];
}

function opencodeBlock(rows: readonly DemoLine[], width: number, block: OpencodeBlock): DemoLine[] {
	return rows.map((row) => opencodeRow(row, width, block));
}

/** Text in opencode's transcript column, which starts under its blocks' text. */
function opencodeText(text: string, width: number, style: DemoStyle): DemoLine[] {
	return wrapDemoLine(
		[span(' '.repeat(OPENCODE_INDENT)), span(text, style)],
		Math.max(1, width - 2),
		OPENCODE_INDENT,
	);
}

/** opencode's diff: each number and sign in a tinted gutter, each changed line tinted to the end. */
function opencodeDiff(detail: readonly DemoDiffLine[], width: number, hidden = 0): DemoLine[] {
	const digits = String(Math.max(0, ...detail.map((line) => line.line))).length;
	const rows = detail.map((line): DemoLine => {
		const number = String(line.line).padStart(digits);
		if (line.sign === ' ') {
			return truncateDemoLine(
				[
					span(number, { foreground: OPENCODE.diffNumber }),
					span('   '),
					span(line.text, OPENCODE_TEXT),
				],
				width,
			);
		}
		const added = line.sign === '+';
		const gutter = added ? OPENCODE.diffAddedNumber : OPENCODE.diffRemovedNumber;
		const body: DemoStyle = {
			background: added ? OPENCODE.diffAddedBackground : OPENCODE.diffRemovedBackground,
			foreground: OPENCODE.text,
		};
		return padDemoLine(
			truncateDemoLine(
				[
					span(number, { background: gutter, foreground: OPENCODE.diffNumber }),
					span(` ${line.sign} `, {
						background: gutter,
						foreground: added ? OPENCODE.diffAdded : OPENCODE.diffRemoved,
					}),
					span(line.text, body),
				],
				width,
			),
			width,
			body,
		);
	});
	if (hidden > 0) rows.push([span(`… +${hidden} lines`, OPENCODE_MUTED)]);
	return rows;
}

/** `text` cut into rows of `width` characters, as opencode wraps a command. */
function characterRows(text: string, width: number): string[] {
	const rows: string[] = [];
	for (const line of text.split('\n')) {
		const characters = [...line];
		if (characters.length === 0) rows.push('');
		for (let start = 0; start < characters.length; start += width) {
			rows.push(characters.slice(start, start + width).join(''));
		}
	}
	return rows;
}

/**
 * The body of opencode's block for a shell call: a running command behind its spinner, a finished
 * one after `$`, each at most two rows; then the tail of its output under how many earlier lines it
 * left out; and a badge once the call moved to the background, whose output it then leaves out.
 */
function opencodeShell(view: DemoToolView, inner: number): DemoLine[] {
	const lineCharacters = Math.max(20, inner - (view.running ? 2 : 0));
	const maximumCharacters = OPENCODE_SHELL_LINES * lineCharacters;
	let command = characterRows(`${view.running ? '' : '$ '}${view.argument}`, lineCharacters);
	if (command.length > 2) {
		const last = [...(command[1] ?? '')];
		const kept = last.length >= lineCharacters ? last.slice(0, -1) : last;
		command = [command[0] ?? '', `${kept.join('')}…`];
	}
	const rows: DemoLine[] = [
		[],
		...command.map((row, index): DemoLine => {
			if (!view.running) return [span(row, OPENCODE_TEXT)];
			return [
				span(index === 0 ? `${BRAILLE_DOTS[0]} ` : '  ', OPENCODE_TEXT),
				span(row, OPENCODE_TEXT),
			];
		}),
	];
	const output = view.background ? '' : (view.result ?? '').trim();
	if (output !== '') {
		const lines = output.split('\n');
		const room = Math.max(1, OPENCODE_SHELL_LINES - command.length - 1);
		const characters = Math.max(1, maximumCharacters - [...command.join('')].length - 2);
		let shown = output;
		if (lines.length > room || [...output].length > characters) {
			const count = Math.max(1, lines.length - (room - 1));
			const label = `(${count} earlier ${count === 1 ? 'line' : 'lines'})`;
			const tail = [...lines.slice(lines.length - Math.min(room - 1, lines.length)).join('\n')];
			const available = characters - label.length - 1;
			shown =
				room <= 1 || available <= 0
					? label
					: `${label}\n${tail.slice(Math.max(0, tail.length - available)).join('')}`;
		}
		rows.push(
			[],
			...shown.split('\n').flatMap((line) => wrapDemoLine([span(line, OPENCODE_MUTED)], inner)),
		);
	}
	if (view.background) {
		rows.push(
			[],
			[span(' Background ', { background: OPENCODE.background, foreground: OPENCODE.muted })],
		);
	}
	rows.push([]);
	return rows;
}

/** opencode's busy bar: three lit blocks sweeping across eight. */
function opencodeBusy(frame: number): DemoLine {
	const steps = 6;
	const sweep = frame % (steps * 2);
	const start = sweep < steps ? sweep : steps * 2 - sweep;
	return Array.from({ length: 8 }, (_, index) =>
		index >= start && index < start + 3
			? span('■', { foreground: OPENCODE.primary })
			: span('⬝', OPENCODE_MUTED),
	);
}

const opencodeLook: DemoAgentLook = {
	background: OPENCODE.background,
	command: 'opencode',
	fullScreen: true,
	// The composer's barred rows, down to its closing edge.
	inputArea: { above: /^\s*┃/u, anchor: /^\s*╹▀{3,}/u },
	label: 'opencode',
	longWait: 'timeout',
	productName: 'OpenCode',
	verbs: ['Working'],
	// Its busy bar stands in the footer.
	activity: () => [],
	// A session opens on the transcript, under the tab row.
	banner: () => [],
	commandApproval: () => ({
		options: ['Allow once', 'Always allow', 'Reject'],
		question: 'Permission required',
	}),
	editApproval: () => ({
		options: ['Allow once', 'Always allow', 'Reject'],
		question: 'Permission required',
	}),
	footer: ({ directory, frame, working }, width) => [
		spread(
			working
				? [
						span('   '),
						...opencodeBusy(frame),
						span(' esc ', OPENCODE_TEXT),
						span('interrupt', OPENCODE_MUTED),
					]
				: [span(`  ${directory}`, OPENCODE_MUTED)],
			[span('ctrl+p ', OPENCODE_TEXT), span('commands', OPENCODE_MUTED), span('  ')],
			width,
		),
		[],
	],
	// A block in the agent's color: the text, then the agent, model and provider, then its lower edge.
	input: ({ text }, width) => {
		const inner = opencodeInner(width);
		const typed = text.length > 0;
		const block: OpencodeBlock = {
			background: OPENCODE.element,
			bar: OPENCODE.agent,
			barBackground: OPENCODE.background,
		};
		const lines = opencodeBlock(
			[
				[],
				...(typed ? wrapDemoLine([span(text, OPENCODE_TEXT)], inner) : [[]]),
				[],
				[
					span('Build', { foreground: OPENCODE.agent }),
					span(' · ', OPENCODE_MUTED),
					span(OPENCODE_MODEL, OPENCODE_TEXT),
				],
			],
			width,
			block,
		);
		lines.push(
			truncateDemoLine(
				[
					span('  '),
					span('╹', { foreground: OPENCODE.agent }),
					span('▀'.repeat(Math.max(0, width - OPENCODE_INDENT)), {
						foreground: OPENCODE.element,
					}),
				],
				width,
			),
		);
		const cursor = cursorAfter(typed ? demoTextWidth(text) : 0, inner, 0);
		return {
			cursor: { column: OPENCODE_INDENT + cursor.column, row: 1 + cursor.row },
			lines,
		};
	},
	message: (text, width) => opencodeText(text, width, OPENCODE_TEXT),
	note: (text, width) => opencodeText(text, width, OPENCODE_MUTED),
	prompt: (text, width) =>
		opencodeBlock(
			[[], ...wrapDemoLine([span(text, OPENCODE_TEXT)], opencodeInner(width)), []],
			width,
			{
				background: OPENCODE.panel,
				bar: OPENCODE.agent,
				barBackground: OPENCODE.panel,
			},
		),
	// The permission takes the composer's place: what it asks on the panel, the choices below.
	question: (view, width) => {
		const inner = opencodeInner(width);
		const asked: DemoLine[] = [
			[],
			[span('△ ', { foreground: OPENCODE.warning }), span('Permission required', OPENCODE_TEXT)],
		];
		if (view.kind === 'command') {
			asked.push([], ...wrapDemoLine([span(`$ ${view.target}`, OPENCODE_TEXT)], inner, 2), []);
		} else {
			asked.push(
				[span('  → ', OPENCODE_MUTED), span(`Edit ${view.target}`, OPENCODE_TEXT)],
				[],
				...opencodeDiff(view.preview, inner),
				[],
			);
		}
		const buttons: DemoLine = view.options.flatMap((option, index) => [
			...(index > 0 ? [span(' ')] : []),
			span(
				` ${option} `,
				index === view.selected
					? { background: OPENCODE.primary, foreground: OPENCODE.background }
					: OPENCODE_TEXT,
			),
		]);
		const hints: DemoLine = [
			span('ctrl+f ', OPENCODE_TEXT),
			span('fullscreen', OPENCODE_MUTED),
			span('  ⇆ ', OPENCODE_TEXT),
			span('select', OPENCODE_MUTED),
			span('  enter ', OPENCODE_TEXT),
			span('confirm', OPENCODE_MUTED),
		];
		const together = demoLineWidth(buttons) + 2 + demoLineWidth(hints) <= inner;
		const actions: readonly DemoLine[] = together
			? [[], [...buttons, span('  '), ...hints], []]
			: [[], buttons, [], hints, []];
		return [
			...opencodeBlock(asked, width, {
				background: OPENCODE.panel,
				bar: OPENCODE.primary,
				barBackground: OPENCODE.panel,
			}),
			...opencodeBlock(actions, width, {
				background: OPENCODE.element,
				bar: OPENCODE.primary,
				barBackground: OPENCODE.panel,
			}),
		];
	},
	title: ({ task }) => (task === null ? 'OpenCode' : `OC | ${task}`),
	tool: (view, width) => {
		const { argument, detail, hidden, kind, running } = view;
		const inner = opencodeInner(width);
		switch (kind) {
			case 'read':
				return opencodeText(`→ Read ${argument}`, width, OPENCODE_MUTED);
			case 'run':
				return opencodeBlock(opencodeShell(view, inner), width, OPENCODE_TOOL_BLOCK);
			case 'edit':
				return opencodeBlock(
					[
						[],
						[span('← Edit ', OPENCODE_TEXT), span(argument, OPENCODE_TEXT)],
						...(running ? [] : [[], ...opencodeDiff(detail, inner, hidden)]),
						[],
					],
					width,
					OPENCODE_TOOL_BLOCK,
				);
			case 'write':
				if (running) return opencodeText(`← Write ${argument}`, width, OPENCODE_MUTED);
				return opencodeBlock(
					[
						[],
						[span('# Wrote ', OPENCODE_TEXT), span(argument, OPENCODE_TEXT)],
						[],
						...detail.map(
							(line): DemoLine => [
								span(String(line.line).padStart(String(detail.length).length), OPENCODE_MUTED),
								span('  '),
								span(line.text, OPENCODE_TEXT),
							],
						),
						...(hidden > 0 ? [[span(`… +${hidden} lines`, OPENCODE_MUTED)]] : []),
						[],
					],
					width,
					OPENCODE_TOOL_BLOCK,
				);
		}
	},
	// The session's tab, marked while it works or waits, then the button for a new one.
	top: ({ frame, state, task }, width) => {
		let marker = span(' ');
		if (state === 'blocked') marker = span('!', { bold: true, foreground: OPENCODE.warning });
		else if (state === 'working') marker = span(frameOf(BRAILLE_DOTS, frame), OPENCODE_MUTED);
		const tab = padDemoLine(
			truncateDemoLine(
				[
					span(' '),
					marker,
					span(' '),
					span(task ?? 'New session', { ...OPENCODE_TEXT, bold: true }),
				],
				OPENCODE_TAB,
			),
			OPENCODE_TAB,
		);
		return [
			truncateDemoLine([...paint(tab, OPENCODE.element), span(' + ', OPENCODE_MUTED)], width),
			[],
		];
	},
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
