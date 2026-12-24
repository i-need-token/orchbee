// The text of a drawn terminal: rows of plain, colored and bold runs.

import type { Cue } from '../cue/cue';

/** The terminal colors a run may take; each maps to a color of the terminal palette. */
type TerminalTone = 'dim' | 'red' | 'green' | 'cyan';

export type TerminalSegment =
	| string
	| { readonly text: string; readonly tone: TerminalTone | 'bold' };

export interface TerminalRow {
	readonly segments: readonly TerminalSegment[];
	/** A prompt the agent was given, drawn on a band across the row. */
	readonly input?: true;
	/** When the row shows while a script plays the figure. */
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

/** A prompt row, drawn on a band. */
export function inputRow(
	strings: TemplateStringsArray,
	...parts: readonly TerminalSegment[]
): TerminalRow {
	return { segments: segmentsOf(strings, parts), input: true };
}

/** `rows` as they show while a script plays their figure. */
export function during(cue: Cue, rows: readonly TerminalRow[]): TerminalRow[] {
	return rows.map((entry) => ({ ...entry, cue }));
}

/** A row of uncolored text, as a program prints it. */
export function textRow(...segments: readonly TerminalSegment[]): TerminalRow {
	return { segments };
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
