import type { languages } from 'monaco-editor/editor/editor.api';

import { GIT_COMMIT_LANGUAGE_ID, GIT_REBASE_LANGUAGE_ID } from './language-ids';
import { TEX_CONFIGURATION } from './tex-configuration';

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

/** A pair that closes itself anywhere. */
function pair(open: string, close: string = open): Pair {
	return { close, open };
}

const STRING = ['string'];
const STRING_AND_COMMENT = ['string', 'comment'];

const C_COMMENTS: languages.CommentRule = { blockComment: ['/*', '*/'], lineComment: '//' };
/** Pressing Enter inside a `//` comment, with more of it after the cursor, continues the comment. */
const CONTINUED_LINE_COMMENT: languages.OnEnterRule = {
	action: { appendText: '// ', indentAction: 0 },
	afterText: /^(?!\s*$)/u,
	beforeText: /^\s*\/\/\s*\S|\s\/\/\s+\S/u,
};

const GIT_CONFIGURATION: Configuration = {
	autoClosingPairs: [
		...ENCLOSING,
		pairOutside(STRING_AND_COMMENT, "'"),
		pairOutside(STRING, '"'),
		pairOutside(STRING_AND_COMMENT, '`'),
		pairOutside(STRING, '/**', ' */'),
	],
	brackets: BRACKETS,
	comments: { blockComment: ['#', ' '], lineComment: '#' },
};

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

/** The configuration of Markdown, which VS Code gives its languages of prompts too. */
const MARKDOWN_CONFIGURATION: Configuration = {
	autoClosingPairs: [...ENCLOSING, pairOutside(STRING, '<', '>')],
	brackets: BRACKETS,
	colorizedBracketPairs: [],
	comments: { blockComment: ['<!--', '-->'] },
	folding: {
		markers: {
			end: /^\s*<!--\s*#?endregion\b.*-->/u,
			start: /^\s*<!--\s*#?region\b.*-->/u,
		},
		offSide: true,
	},
	surroundingPairs: [
		ROUND,
		SQUARE,
		pair('`'),
		pair('_'),
		pair('*'),
		CURLY,
		pair("'"),
		pair('"'),
		pair('<', '>'),
		pair('~'),
		pair('$'),
	],
	// Single underscores join a word's parts.
	wordPattern:
		/[\p{Alphabetic}\p{Number}\p{Nonspacing_Mark}](?:_?[\p{Alphabetic}\p{Number}\p{Nonspacing_Mark}])*/gu,
};

/** C-like languages that close quotes only outside strings and continue line comments. */
const SLASH_COMMENT_CONFIGURATION: Configuration = {
	autoClosingPairs: [...ENCLOSING, pairOutside(STRING, '"'), pairOutside(STRING, "'")],
	brackets: BRACKETS,
	comments: C_COMMENTS,
	onEnterRules: [CONTINUED_LINE_COMMENT],
};

/** What VS Code's configurations of its languages add to Monaco's, by language. */
export const LANGUAGE_CONFIGURATIONS: Readonly<Record<string, Configuration>> = {
	chatagent: MARKDOWN_CONFIGURATION,
	'cuda-cpp': {
		autoClosingPairs: [
			SQUARE,
			CURLY,
			ROUND,
			pairOutside(STRING_AND_COMMENT, "'"),
			pairOutside(STRING, '"'),
			pairOutside(STRING_AND_COMMENT, '/*', '*/'),
			pairOutside(STRING, '/**', ' */'),
		],
		brackets: BRACKETS,
		comments: C_COMMENTS,
		folding: {
			markers: {
				end: /^\s*#\s*pragma\s+endregion\b/u,
				start: /^\s*#\s*pragma\s+region\b/u,
			},
		},
		indentationRules: {
			decreaseIndentPattern: /^\s*[)\]}].*$/u,
			increaseIndentPattern: /^.*(\{[^}]*|\([^)]*|\[[^\]]*)$/u,
		},
		onEnterRules: [
			// The line after a body of one line that follows `if`, `else`, `for` or `while` goes back out.
			{
				action: { indentAction: 3 },
				beforeText: /^\s+([^\s{i]|i(?!f\b))/u,
				previousLineText: /^\s*(((else ?)?if|for|while)\s*\(.*\)\s*|else\s*)$/u,
			},
			CONTINUED_LINE_COMMENT,
		],
		surroundingPairs: [...ENCLOSING, pair('"'), pair("'"), pair('<', '>')],
		// A dollar sign is part of a word.
		wordPattern: /(-?\d*\.\d\w*)|([^\s!"#%&'()*+,./:;<=>?@[\\\]^`{|}~-]+)/gu,
	},
	diff: { brackets: BRACKETS, comments: { blockComment: ['#', ' '], lineComment: '#' } },
	dockercompose: {
		autoClosingPairs: [...ENCLOSING, pair('"'), pair("'")],
		brackets: BRACKETS,
		comments: { lineComment: '#' },
		folding: {
			markers: { end: /^\s*#\s*endregion\b/u, start: /^\s*#\s*region\b/u },
			offSide: true,
		},
		indentationRules: {
			decreaseIndentPattern: /^\s+\}$/u,
			increaseIndentPattern: /^.*[:-] ?(\{[^"'}]*|\([^"')]*)?$/u,
		},
	},
	dotenv: {
		autoClosingPairs: [...ENCLOSING, pair('"'), pair("'")],
		brackets: BRACKETS,
		comments: { lineComment: '#' },
	},
	[GIT_COMMIT_LANGUAGE_ID]: GIT_CONFIGURATION,
	[GIT_REBASE_LANGUAGE_ID]: GIT_CONFIGURATION,
	groovy: SLASH_COMMENT_CONFIGURATION,
	hlsl: {
		autoClosingPairs: [...ENCLOSING, pair('"')],
		brackets: BRACKETS,
		comments: C_COMMENTS,
	},
	ignore: {
		autoClosingPairs: [
			...ENCLOSING,
			pairOutside(STRING_AND_COMMENT, "'"),
			pairOutside(STRING, '"'),
			pairOutside(STRING_AND_COMMENT, '`'),
		],
		comments: { lineComment: '#' },
	},
	ini: {
		autoClosingPairs: [...ENCLOSING, pairOutside(STRING, '"'), pairOutside(STRING, "'")],
		brackets: BRACKETS,
		comments: { blockComment: [';', ' '], lineComment: ';' },
	},
	instructions: MARKDOWN_CONFIGURATION,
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
	latex: TEX_CONFIGURATION,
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
	'objective-cpp': SLASH_COMMENT_CONFIGURATION,
	prompt: MARKDOWN_CONFIGURATION,
	properties: {
		autoClosingPairs: [...ENCLOSING, pairOutside(STRING, '"')],
		brackets: BRACKETS,
		comments: { blockComment: ['#', ' '], lineComment: '#' },
		surroundingPairs: [...ENCLOSING, pair('"'), pair("'")],
	},
	raku: {
		autoClosingPairs: [
			...ENCLOSING,
			pairOutside(STRING, '"'),
			pairOutside(STRING, "'"),
			pairOutside(STRING, '`'),
		],
		brackets: BRACKETS,
		comments: { lineComment: '#' },
	},
	shaderlab: {
		autoClosingPairs: [...ENCLOSING, pairOutside(STRING, '"')],
		brackets: BRACKETS,
		comments: C_COMMENTS,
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
	skill: MARKDOWN_CONFIGURATION,
	snippets: JSON_CONFIGURATION,
	tex: TEX_CONFIGURATION,
	xsl: {
		brackets: [['<!--', '-->'], ['<', '>'], ...BRACKETS],
		comments: { blockComment: ['<!--', '-->'] },
		// A hyphen is part of a word.
		wordPattern: /(-?\d*\.\d\w*)|([^\s!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~]+)/gu,
	},
};
