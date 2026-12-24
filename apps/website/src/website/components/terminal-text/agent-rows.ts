// The parts of an Agent's screen that stay the same whatever it works on: what it shows when it starts,
// its composer and the lines under it, each as its current release draws them. An Agent writes in its
// own English in every page language.

import {
	BLANK,
	bold,
	codexBlock,
	CURSOR,
	cyan,
	dim,
	row,
	ruleRow,
	textRow,
	toned,
	type TerminalRow,
} from './terminal-row';

/** Claude Code's mascot with its version, its model and the folder it works in. */
export function claudeBanner(folder: string): TerminalRow[] {
	const beside = ' '.repeat(11);
	return [
		BLANK,
		{ ...row`${beside}${bold('Claude Code')}${dim(' v2.1.337')}`, art: 'claude' },
		row`${beside}${dim('Opus 5.5 · Claude Max')}`,
		{ ...row`${beside}${dim(folder)}`, cut: true },
		BLANK,
	];
}

/** Claude Code's composer between its two rules, with what it holds, and its mode under it. */
export function claudeComposer(
	input: readonly TerminalRow[],
	working: readonly TerminalRow[],
): TerminalRow[] {
	return [ruleRow('claude'), ...input, ruleRow('claude'), ...working];
}

/** Claude Code's empty composer. */
export const CLAUDE_INPUT: TerminalRow = row`❯ ${CURSOR}`;

/** The line under Claude Code's composer, while it waits for the person and while it works. */
export const CLAUDE_READY: TerminalRow = textRow(dim('  ⏸ manual mode on'));
export const CLAUDE_WORKING: TerminalRow = textRow(dim('  ⏸ manual mode on · esc to interrupt'));

/** Codex's name and the folder it works in. */
export function codexBanner(folder: string): TerminalRow[] {
	return [
		BLANK,
		row`  >_ ${bold('OpenAI Codex')}${dim(' (v0.174.0)')}`,
		{ ...textRow(dim(`     ${folder}`)), cut: true },
		BLANK,
	];
}

/** Codex's composer on its block, and the lines under it. */
export function codexComposer(folder: string): TerminalRow[] {
	return [
		...codexBlock(row`${bold('›')} ${dim('Ask Codex to do anything')}`),
		{ ...textRow(dim(`  GPT-6.2-Sol default · ${folder}`)), cut: true },
		textRow(dim('  ? for shortcuts')),
	];
}

/** Codex asking whether it may run `command`. */
export function codexAsks(command: string): TerminalRow[] {
	return [
		BLANK,
		row`  ${bold('Would you like to run the following command?')}`,
		BLANK,
		textRow(`  $ ${command}`),
		BLANK,
		BLANK,
		row`${cyan('› 1. Yes, proceed (y)')}`,
		textRow(`  2. Yes, and don't ask again for commands that start with \`${command}\` (p)`),
		textRow('  3. No, and tell Codex what to do differently (esc)'),
		BLANK,
		textRow(dim('  Press enter to confirm or esc to cancel')),
	];
}

/** The arch of Antigravity CLI with its version, its model and the folder it works in. */
export function agyBanner(folder: string): TerminalRow[] {
	const beside = ' '.repeat(18);
	return [
		BLANK,
		{ ...row`${beside}${toned('agy', 'Antigravity CLI 1.5.25')}`, art: 'agy' },
		row`${beside}${toned('agy-subtle', 'Gemini 4 Carbon (High)')}`,
		{ ...row`${beside}${toned('agy-subtle', folder)}`, cut: true },
		BLANK,
		BLANK,
		BLANK,
		ruleRow('agy'),
	];
}

/** Antigravity CLI's composer between its two rules, and the line under it. */
export function agyComposer(hint: '? for shortcuts' | 'esc to cancel'): TerminalRow[] {
	return [ruleRow('agy'), row`> ${CURSOR}`, ruleRow('agy'), textRow(toned('agy-muted', hint))];
}
