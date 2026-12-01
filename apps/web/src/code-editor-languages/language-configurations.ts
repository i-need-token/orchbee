import type { languages } from 'monaco-editor/editor/editor.api';

import { GIT_COMMIT_LANGUAGE_ID } from './language-ids';

type Configuration = languages.LanguageConfiguration;
type Pair = languages.IAutoClosingPair;

const CURLY: Pair = { close: '}', open: '{' };
const ROUND: Pair = { close: ')', open: '(' };
const SQUARE: Pair = { close: ']', open: '[' };
const ENCLOSING: Pair[] = [CURLY, SQUARE, ROUND];
const BRACKETS: languages.CharacterPair[] = [
	['{', '}'],
	['[', ']'],
	['(', ')'],
];

/** A pair that closes itself anywhere but in the kinds of text it names. */
function pairOutside(
	notIn: string[],
	open: string,
	close: string = open,
): languages.IAutoClosingPairConditional {
	return { close, notIn, open };
}

const STRING = ['string'];
const STRING_AND_COMMENT = ['string', 'comment'];

const JSON_CONFIGURATION: Configuration = {
	autoClosingPairs: [
		pairOutside(STRING, '{', '}'),
		pairOutside(STRING, '[', ']'),
		pairOutside(STRING, '"'),
	],
	brackets: [
		['{', '}'],
		['[', ']'],
	],
	comments: { blockComment: ['/*', '*/'], lineComment: '//' },
	wordPattern: /(-?\d*\.\d\w*)|([^[{\]}:",\s]+)/gu,
};

/** What VS Code's configurations of its languages add to Monaco's, by language. */
export const LANGUAGE_CONFIGURATIONS: Readonly<Record<string, Configuration>> = {
	[GIT_COMMIT_LANGUAGE_ID]: {
		autoClosingPairs: [
			...ENCLOSING,
			pairOutside(STRING_AND_COMMENT, "'"),
			pairOutside(STRING, '"'),
			pairOutside(STRING_AND_COMMENT, '`'),
			pairOutside(STRING, '/**', ' */'),
		],
		brackets: BRACKETS,
		comments: { lineComment: '#' },
	},
	jade: {
		autoClosingPairs: [...ENCLOSING, pairOutside(STRING, '"'), pairOutside(STRING, "'")],
		brackets: BRACKETS,
		comments: { lineComment: '//-' },
		folding: { offSide: true },
		surroundingPairs: [...ENCLOSING, { close: "'", open: "'" }, { close: '"', open: '"' }],
	},
	json: JSON_CONFIGURATION,
	jsonc: JSON_CONFIGURATION,
	jsonl: JSON_CONFIGURATION,
	makefile: {
		autoClosingPairs: [
			...ENCLOSING,
			pairOutside(STRING_AND_COMMENT, "'"),
			pairOutside(STRING_AND_COMMENT, '"'),
		],
		brackets: BRACKETS,
		// A comment that starts a recipe's line after its tab is the shell's.
		comments: { lineComment: { comment: '#', noIndent: true } },
	},
	shellscript: {
		autoClosingPairs: [
			...ENCLOSING,
			pairOutside(STRING, '"'),
			pairOutside(STRING, "'"),
			pairOutside(STRING, '`'),
		],
		brackets: BRACKETS,
		comments: { lineComment: '#' },
		folding: {
			markers: {
				end: /^\s*#\s*#?endregion\b.*/u,
				start: /^\s*#\s*#?region\b/u,
			},
		},
		surroundingPairs: [
			...ENCLOSING,
			{ close: '"', open: '"' },
			{ close: "'", open: "'" },
			{ close: '`', open: '`' },
		],
	},
	snippets: JSON_CONFIGURATION,
};
