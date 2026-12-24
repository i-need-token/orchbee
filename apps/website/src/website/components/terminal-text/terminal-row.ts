// The text of a drawn terminal: rows of plain, colored and bold runs, and what an Agent's screen has
// besides them: bands, rules, text someone is typing, and a spinner.

import type { Changing, Cue, Typing } from '../figure/tellStory';

/** The colors and weights a run may take. Each maps to the terminal palette, or to a color an Agent
 * brings of its own. */
type TerminalTone =
	| 'agy'
	| 'agy-gold'
	| 'agy-green'
	| 'agy-muted'
	| 'agy-subtle'
	| 'bold'
	| 'claude'
	| 'cyan'
	| 'dim'
	| 'green'
	| 'red';

/** Whose spinner a row shows while its Agent works. */
type TerminalSpinner = 'agy' | 'claude' | 'codex';

export type TerminalSegment =
	| string
	| { readonly text: string; readonly tone: TerminalTone }
	/** Text someone types letter by letter. */
	| { readonly typed: string; readonly typing: Typing }
	| { readonly spinner: TerminalSpinner }
	/** How long an Agent has worked, which goes on counting. */
	| { readonly clock: Changing<string> }
	/** The terminal's cursor. */
	| { readonly cursor: true };

/** A band across a row: a prompt Claude Code was given, or the block Codex sets prompts and its
 * composer on. */
type TerminalBand = 'claude' | 'codex';

/** A line across a row, in the color its Agent draws it. */
type TerminalRule = 'agy' | 'claude';

/** An Agent's own picture beside its name at the top of its screen. */
export type TerminalArt = 'agy' | 'claude';

export interface TerminalRow {
	readonly segments: readonly TerminalSegment[];
	readonly band?: TerminalBand;
	readonly rule?: TerminalRule;
	/** A picture that starts on this row, at the screen's left edge, and runs on under it. */
	readonly art?: TerminalArt;
	/** Whether its Agent cuts it at the screen's edge with an ellipsis instead of wrapping it. */
	readonly cut?: boolean;
	/** When the row shows. */
	readonly cue?: Cue;
}

function segmentsOf(
	strings: TemplateStringsArray,
	parts: readonly TerminalSegment[],
): TerminalSegment[] {
	const segments: TerminalSegment[] = [];
	strings.forEach((text, index) => {
		if (text !== '') segments.push(text);
		const part = parts[index];
		if (part !== undefined) segments.push(part);
	});
	return segments;
}

/** A row written as a template: row`● ${bold('Read')} ${dim('src/app.ts')}`. */
export function row(
	strings: TemplateStringsArray,
	...parts: readonly TerminalSegment[]
): TerminalRow {
	return { segments: segmentsOf(strings, parts) };
}

/** A prompt Claude Code was given, on its band. */
export function inputRow(
	strings: TemplateStringsArray,
	...parts: readonly TerminalSegment[]
): TerminalRow {
	return { segments: segmentsOf(strings, parts), band: 'claude' };
}

/** Rows on the block Codex tints, a row taller above and below. */
export function codexBlock(...rows: readonly TerminalRow[]): TerminalRow[] {
	return [BLANK, ...rows, BLANK].map((entry) => ({ ...entry, band: 'codex' }));
}

/** A line across the screen. */
export function ruleRow(rule: TerminalRule): TerminalRow {
	return { segments: [], rule };
}

/** `rows` as they show during `cue`. */
export function during(cue: Cue, rows: readonly TerminalRow[]): TerminalRow[] {
	return rows.map((entry) => ({ ...entry, cue }));
}

/** A row of uncolored text, as a program prints it. */
export function textRow(...segments: readonly TerminalSegment[]): TerminalRow {
	return { segments };
}

export const BLANK: TerminalRow = { segments: [] };

export const CURSOR: TerminalSegment = { cursor: true };

export function toned(tone: TerminalTone, text: string): TerminalSegment {
	return { text, tone };
}

export function typed(text: string, typing: Typing): TerminalSegment {
	return { typed: text, typing };
}

export function clock(value: Changing<string>): TerminalSegment {
	return { clock: value };
}

export function spinner(of: TerminalSpinner): TerminalSegment {
	return { spinner: of };
}

export function bold(text: string): TerminalSegment {
	return { text, tone: 'bold' };
}

export function dim(text: string): TerminalSegment {
	return { text, tone: 'dim' };
}

export function red(text: string): TerminalSegment {
	return { text, tone: 'red' };
}

export function green(text: string): TerminalSegment {
	return { text, tone: 'green' };
}

export function cyan(text: string): TerminalSegment {
	return { text, tone: 'cyan' };
}
