import type { languages } from 'monaco-editor/editor/editor.api';

type Bracket = languages.CharacterPair;

/** The delimiters that `\left` and the sized commands such as `\bigl` take, each with its closer. */
const DELIMITERS: readonly Bracket[] = [
	['(', ')'],
	['[', ']'],
	['\\{', '\\}'],
	['\\langle', '\\rangle'],
	['|', '|'],
	['\\vert', '\\vert'],
	['\\lvert', '\\rvert'],
	['\\|', '\\|'],
	['\\lVert', '\\rVert'],
	['\\Vert', '\\Vert'],
];
/** The delimiters across from which `\left.` or `\right.`, which show none, can stand. */
const DOTTED = DELIMITERS.filter(([open]) => ['(', '[', '\\{', '|'].includes(open));
/** The delimiters whose pair of commands closes itself. */
const SELF_CLOSING = DELIMITERS.slice(0, 3);
/** The commands that open and close a delimiter: `\left` and `\right`, then each size's. */
const COMMANDS: readonly Bracket[] = [
	['left', 'right'],
	...['big', 'Big', 'bigg', 'Bigg'].map((size): Bracket => [`${size}l`, `${size}r`]),
];

/** What only `\left` and `\right` go around: an interval, a dot on one side, or angle brackets. */
const LEFT_RIGHT_ONLY: readonly Bracket[] = [
	['(', ']'],
	['[', ')'],
	['<', '>'],
	...DOTTED.flatMap(([open, close]): Bracket[] => [
		[open, '.'],
		['.', close],
	]),
];

function around([left, right]: Bracket, [open, close]: Bracket): Bracket {
	return [`\\${left}${open}`, `\\${right}${close}`];
}

function pair([open, close]: Bracket): languages.IAutoClosingPair {
	return { close, open };
}

/**
 * Brackets as VS Code pairs them in TeX: the plain ones, with half-open intervals; any pair of
 * commands around a delimiter; and `\left` and `\right` also around an interval, a dot on one side
 * or angle brackets.
 */
const BRACKETS: Bracket[] = [
	['{', '}'],
	['[', ']'],
	['(', ')'],
	['[', ')'],
	['(', ']'],
	['\\{', '\\}'],
	['\\langle', '\\rangle'],
	['\\lvert', '\\rvert'],
	['\\lVert', '\\rVert'],
	...COMMANDS.flatMap((commands) => DELIMITERS.map((delimiter) => around(commands, delimiter))),
	...LEFT_RIGHT_ONLY.map((delimiter) => around(['left', 'right'], delimiter)),
];

/** TeX's and LaTeX's configuration, which VS Code shares between them. */
export const TEX_CONFIGURATION: languages.LanguageConfiguration = {
	autoCloseBefore: ';:.,={}])>\\` \n\t$',
	autoClosingPairs: [
		...COMMANDS.flatMap((commands) =>
			SELF_CLOSING.map((delimiter) => pair(around(commands, delimiter))),
		),
		{ close: '\\)', open: '\\(' },
		{ close: '\\]', open: '\\[' },
		{ close: '\\}', open: '\\{' },
		{ close: '}', open: '{' },
		{ close: ']', open: '[' },
		{ close: ')', open: '(' },
		{ close: "'", open: '`' },
	],
	brackets: BRACKETS,
	comments: { lineComment: '%' },
	folding: {
		markers: {
			end: /^\s*(?:%\s*endregion|%?\s*\\endgroup)\b/u,
			start: /^\s*(?:%\s*region|%?\s*\\begingroup)\b/u,
		},
	},
	indentationRules: {
		decreaseIndentPattern: /^\s*\\end\{(?!document)/u,
		increaseIndentPattern: /\\begin\{(?!document)([^}]*)\}(?!.*\\end\{\1\})/u,
	},
	surroundingPairs: [
		{ close: '}', open: '{' },
		{ close: ']', open: '[' },
		{ close: ')', open: '(' },
		{ close: '"', open: '"' },
		{ close: "'", open: "'" },
		{ close: "'", open: '`' },
		{ close: '$', open: '$' },
	],
	wordPattern: /[\p{Alphabetic}\p{Number}\p{Nonspacing_Mark}]+/gu,
};
