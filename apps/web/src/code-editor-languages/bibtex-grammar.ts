import type { languages } from 'monaco-editor/editor/editor.api';

/**
 * BibTeX's databases. Text outside an entry is a comment; an entry's state carries the bracket that
 * ends it, and a value's braces nest.
 */
export const BIBTEX_GRAMMAR: languages.IMonarchLanguage = {
	defaultToken: '',
	ignoreCase: true,
	start: 'root',
	tokenizer: {
		braces: [
			[/\{/u, { next: '@braces', token: '' }],
			[/\}/u, { next: '@pop', token: '' }],
			[/[^{}]+/u, ''],
		],
		entry: [
			[/[)}]/u, { cases: { '$0==$S2': { next: '@pop', token: '' }, '@default': '' } }],
			[/([^\s"#%'(),={}][^\s"#%'(),={}]*)(\s*)(=)/u, ['key', '', '']],
			[/\d+/u, 'number'],
			[/\{/u, { next: '@braces', token: '' }],
			[/"/u, { next: '@quoted', token: '' }],
			[/[A-Z_a-z][\w!$&*+./:;<>?@[\\\]^`|~-]*/u, 'variable'],
			[/[^\w"(){}]+|./u, ''],
		],
		quoted: [
			[/"/u, { next: '@pop', token: '' }],
			[/\{/u, { next: '@braces', token: '' }],
			[/[^"{]+/u, ''],
		],
		root: [
			[/@@comment(?=[\s({])/u, 'comment'],
			[/(@@(?:preamble|string))(\s*)(\{)/u, ['keyword', '', { next: '@entry.}', token: '' }]],
			[/(@@(?:preamble|string))(\s*)(\()/u, ['keyword', '', { next: '@entry.)', token: '' }]],
			// An entry's type is a word, which a longer run would be looked through again from each `@`.
			[
				/(@@[^\s(){}@]{1,64})(\s*)(\{)(\s*)([^\s,}]*)/u,
				['keyword', '', '', '', { next: '@entry.}', token: 'type' }],
			],
			[
				/(@@[^\s(){}@]{1,64})(\s*)(\()(\s*)([^\s,)]*)/u,
				['keyword', '', '', '', { next: '@entry.)', token: 'type' }],
			],
			[/[^@]+|@/u, 'comment'],
		],
	},
	unicode: true,
};
