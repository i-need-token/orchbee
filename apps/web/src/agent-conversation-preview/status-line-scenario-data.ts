import type { AgentScreenRow } from '../agent-conversation-model';

/** Colors of the terminal's theme, by their numbers there. */
const RED = 1;
const GREEN = 2;
const YELLOW = 3;
const BLUE = 4;
const MAGENTA = 5;
const CYAN = 6;
const GRAY = 8;

/** Symbols that only the terminals' own face draws: a branch, and the end of a segment. */
const BRANCH = '\uE0A0';
const SEGMENT_END = '\uE0B0';

/** One row, whose parts have a color each and a wide gap between them. */
export const ONE_ROW_STATUS_LINE: readonly AgentScreenRow[] = [
	[
		{ bold: true, foreground: GREEN, text: 'sam@orchard' },
		{ text: '  ' },
		{ bold: true, foreground: BLUE, text: '~/code/shop' },
		{ text: '  ' },
		{ foreground: YELLOW, text: `${BRANCH} fix/cart-total*` },
		{ text: '  ' },
		{ foreground: CYAN, text: 'Gemini 3.1 Pro (High)' },
		{ foreground: GRAY, text: '  41% context' },
	],
];

/** Three rows with a margin of their own: bars, segments on grounds of their own, and a long one. */
export const THREE_ROW_STATUS_LINE: readonly AgentScreenRow[] = [
	[
		{ text: ' ' },
		{ background: '#3b5b92', foreground: '#ffffff', text: ' shop ' },
		{ background: '#4a7a4f', foreground: '#3b5b92', text: SEGMENT_END },
		{ background: '#4a7a4f', foreground: '#ffffff', text: ` ${BRANCH} fix/cart-total ` },
		{ foreground: '#4a7a4f', text: SEGMENT_END },
		{ text: ' ' },
		{ inverse: true, text: ' PLAN ' },
	],
	[
		{ text: ' context ' },
		{ foreground: GREEN, text: '████████' },
		{ dim: true, foreground: GREEN, text: '░░░░░░░░░░░░' },
		{ text: ' 41%   week ' },
		{ foreground: YELLOW, text: '██████████████' },
		{ dim: true, foreground: YELLOW, text: '░░░░░░' },
		{ text: ' 72%, resets ' },
		{ italic: true, text: 'Tue 09:00' },
	],
	[
		{ foreground: GRAY, text: ' last: ' },
		{
			text: 'The total rounds each line before it adds them up, so a cart with three items at 33.335 comes out a cent short; the fix rounds once, at the end',
		},
	],
];

function meter(name: string, color: number, tenths: number, said: string): AgentScreenRow {
	return [
		{ foreground: GRAY, text: '│ ' },
		{ text: name.padEnd(12) },
		{ foreground: color, text: '█'.repeat(tenths) },
		{ dim: true, foreground: color, text: '░'.repeat(10 - tenths) },
		{ text: ` ${said}` },
	];
}

function heading(text: string): AgentScreenRow {
	return [
		{ foreground: GRAY, text: '├─ ' },
		{ bold: true, foreground: MAGENTA, text },
	];
}

/** Fourteen rows, as a dashboard draws them, with a blank one before and after. */
export const FOURTEEN_ROW_STATUS_LINE: readonly AgentScreenRow[] = [
	[],
	[
		{ foreground: GRAY, text: '╭─ ' },
		{ bold: true, foreground: CYAN, text: 'Gemini 3.1 Pro (High)' },
		{ foreground: GRAY, text: ' · v1.6.4' },
	],
	meter('context', GREEN, 4, '41% of 1M'),
	meter('five hours', YELLOW, 7, '72%, resets 14:20'),
	meter('week', RED, 9, '91%, resets Tue'),
	heading('repository'),
	[
		{ foreground: GRAY, text: '│ ' },
		{ foreground: BLUE, text: 'fix/cart-total' },
		{ foreground: GREEN, text: ' +48' },
		{ foreground: RED, text: ' −12' },
	],
	[{ foreground: GRAY, text: '│ ' }, { text: 'src/cart/total.ts, src/cart/total.test.ts' }],
	heading('session'),
	[{ foreground: GRAY, text: '│ ' }, { text: '↑ 116.7k · ↓ 35.4k · 26 min' }],
	[{ foreground: GRAY, text: '│ ' }, { text: 'subagents 2 · tasks 1' }],
	heading('checks'),
	[
		{ foreground: GRAY, text: '│ ' },
		{ foreground: GREEN, text: '✓ ' },
		{ text: 'types  ' },
		{ foreground: GREEN, text: '✓ ' },
		{ text: 'lint  ' },
		{ foreground: RED, text: '✗ ' },
		{ text: 'tests' },
	],
	[{ foreground: GRAY, text: '│ ' }, { text: 'last run 2 min ago' }],
	[{ foreground: GRAY, text: '╰─' }],
	[],
];
