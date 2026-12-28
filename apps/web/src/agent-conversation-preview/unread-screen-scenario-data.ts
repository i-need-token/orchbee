import type { AgentScreen, AgentScreenRow } from '../agent-conversation-model';

/** Colors of the terminal's theme, by their numbers there. */
const RED = 1;
const GREEN = 2;
const YELLOW = 3;
const BLUE = 4;
const CYAN = 6;
const GRAY = 8;

const COLUMNS = 96;
const RULE: AgentScreenRow = [{ foreground: GRAY, text: '─'.repeat(COLUMNS) }];

function screenOf(rows: readonly AgentScreenRow[]): AgentScreen {
	return { rows, size: { columns: COLUMNS, rows: 30 }, version: '1.6.4' };
}

function limit(name: string, color: number, tenths: number, said: string): AgentScreenRow {
	return [
		{ text: `  ${name.padEnd(14)}` },
		{ foreground: color, text: '█'.repeat(tenths * 2) },
		{ foreground: GRAY, text: `${'░'.repeat(20 - tenths * 2)}  ` },
		{ text: said },
	];
}

/** A page of more rows than the card shows at once, with the person's status line at its foot. */
export const LONG_UNREAD_SCREEN: AgentScreen = screenOf([
	[],
	RULE,
	[
		{ bold: true, foreground: YELLOW, text: '  ⚠ You are out of quota' },
		{ text: ' for Gemini 3.1 Pro (High)' },
	],
	[],
	[{ text: '  Your plan covers a limit for five hours and one for the week.' }],
	[{ text: '  ' }, { foreground: BLUE, text: 'Learn more', underline: true }],
	[],
	limit('Five hours', RED, 10, 'resets 14:20'),
	limit('Week', YELLOW, 7, 'resets Tue 09:00'),
	[],
	[{ bold: true, text: '  What would you like to do?' }],
	[],
	[{ bold: true, foreground: CYAN, text: '  > 1. Wait, and go on once it resets' }],
	[{ text: '    2. Switch to Gemini 3.5 Flash' }],
	[{ text: '    3. Change the plan' }],
	[],
	[{ foreground: GRAY, text: '  ↑/↓ Navigate · enter Select · esc Cancel' }],
	RULE,
	[
		{ foreground: GREEN, text: '  ~/projects/storefront' },
		{ foreground: GRAY, text: '  ·  ' },
		{ foreground: YELLOW, text: 'fix/cart-total' },
		{ foreground: GRAY, text: '  ·  41% context' },
	],
	[],
]);

/** A question of a few rows, which holds up the turn that asks it. */
export const SHORT_UNREAD_SCREEN: AgentScreen = screenOf([
	[],
	RULE,
	[{ bold: true, text: '  The dev server asks for a port' }],
	[],
	[{ text: '  Port 3000 is taken by another process. Use 3001 instead?' }],
	[],
	[
		{ bold: true, foreground: CYAN, text: '  [Y]es' },
		{ text: '   [N]o   ' },
		{ foreground: GRAY, text: 'answered by itself in 45s' },
	],
	RULE,
	[],
]);
