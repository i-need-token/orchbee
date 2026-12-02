import type { languages } from 'monaco-editor/editor/editor.api';

interface CFamilyGrammarOptions {
	/** The words that are neither names nor types. */
	readonly keywords: readonly string[];
	/** The rules of the language that C has none like, which come before C's. */
	readonly rules?: languages.IMonarchLanguageRule[];
	/** The states that those rules enter. */
	readonly states?: Readonly<Record<string, languages.IMonarchLanguageRule[]>>;
	/** The names that the language itself gives to types. */
	readonly types?: readonly string[];
	/** The names that the language itself gives to values. */
	readonly variables?: readonly string[];
}

/**
 * The grammar of a language that shares C's preprocessor, comments, literals and names. Rules see a
 * line's break as a character, since a directive ends with its line unless a backslash does.
 */
export function cFamilyGrammar({
	keywords,
	rules = [],
	states = {},
	types = [],
	variables = [],
}: CFamilyGrammarOptions): languages.IMonarchLanguage {
	return {
		defaultToken: '',
		includeLF: true,
		keywords: [...keywords],
		start: 'root',
		tokenizer: {
			...states,
			character: [
				{ include: '@escapes' },
				[/[^'\\\n]+/u, 'string'],
				[/['\n]/u, { next: '@pop', token: 'string' }],
			],
			comment: [
				[/[^*]+/u, 'comment'],
				[/\*\//u, { next: '@pop', token: 'comment' }],
				[/\*/u, 'comment'],
			],
			// What a directive says of itself has its color, and the code it holds that of code.
			directive: [
				[/\\\n/u, 'string.escape'],
				[/\n/u, { next: '@pop', token: '' }],
				[/[()[\]{},;]/u, 'keyword'],
				{ include: '@tokens' },
			],
			escapes: [
				[/\\(?:[0-7]{1,3}|x[\dA-Fa-f]+|u[\dA-Fa-f]{4}|U[\dA-Fa-f]{8}|.)/u, 'string.escape'],
				[/\\\n/u, 'string.escape'],
			],
			include: [
				[/<[^>\n]*>|"[^"\n]*"/u, 'string'],
				[/(?=.|\n)/u, { switchTo: '@directive', token: '' }],
			],
			raw: [
				[
					/\)([^\s()\\".]{0,16})"/u,
					{ cases: { '$1==$S2': { next: '@pop', token: 'string' }, '@default': 'string' } },
				],
				[/[^)]+|\)/u, 'string'],
			],
			root: [
				[
					/^([^\S\n]*#[^\S\n]*(?:import|include)\w*)([^\S\n]*)/u,
					['keyword', { next: '@include', token: '' }],
				],
				[/^[^\S\n]*#[^\S\n]*\w*/u, { next: '@directive', token: 'keyword' }],
				{ include: '@tokens' },
				[/\n/u, ''],
			],
			string: [
				{ include: '@escapes' },
				[/%(?:%|[-+ #0]*[\d*]*(?:\.[\d*]+)?(?:hh|ll|[hjlLqtz])?[A-Za-z@])/u, 'string.escape'],
				[/[^"%\\\n]+|%/u, 'string'],
				[/["\n]/u, { next: '@pop', token: 'string' }],
			],
			tokens: [
				[/[^\S\n]+/u, ''],
				[/\/\/(?:[^\\\n]|\\(?:.|\n))*/u, 'comment'],
				[/\/\*/u, { next: '@comment', token: 'comment' }],
				...rules,
				[/(?:u8|[LuU])?R"([^\s()\\".]{0,16})\(/u, { next: '@raw.$1', token: 'string' }],
				[/(?:u8|[LuU])?"/u, { next: '@string', token: 'string' }],
				[/(?:u8|[LuU])?'/u, { next: '@character', token: 'string' }],
				[
					/(?:0[Xx][\dA-Fa-f'.]+(?:[Pp][+-]?\d+)?|0[Bb][01']+|(?:\d[\d']*\.?[\d']*|\.\d[\d']*)(?:[Ee][+-]?\d+)?)\w*/u,
					'number',
				],
				[
					/[A-Z_a-z]\w*/u,
					{
						cases: {
							'@keywords': 'keyword',
							'@types': 'type',
							'@variables': 'variable',
							'@default': '',
						},
					},
				],
				[/[^\w\s"'/@\\]+|./u, ''],
			],
		},
		types: [...types],
		unicode: true,
		variables: [...variables],
	};
}
