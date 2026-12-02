import type { languages } from 'monaco-editor/editor/editor.api';

/**
 * Files of environment variables, one to a line. A value is a number only when it is nothing else,
 * and a quoted string runs to the last quote of its kind on its line, as VS Code reads it.
 */
export const DOTENV_GRAMMAR: languages.IMonarchLanguage = {
	defaultToken: '',
	start: 'root',
	tokenizer: {
		// A longer name is no variable's, and looking for its end from every `${` would take long.
		interpolation: [[/(\$\{)([^\n}]{0,256})(\})/u, ['keyword', 'variable', 'keyword']]],
		quoted: [
			[/^/u, { next: '@pop', token: '' }],
			[/"(?=[^\n"]*")/u, 'string'],
			[/"/u, { next: '@pop', token: 'string' }],
			[/\\(?:["'\\bfnrt]|u[\dA-F]{4})/u, 'string.escape'],
			{ include: '@interpolation' },
			[/[^"$\\]+|[$\\]/u, 'string'],
		],
		root: [
			[/^\s?#.*/u, 'comment'],
			[
				/^([\t ]*)((?:export[\t ]+)?)([\w.-]+[\t ]*)(=[\t ]*)([+-]?\d[\d_]*(?:\.\d[\d_]*)?)([\t ]*)((?:#.*)?)$/u,
				['', 'keyword', 'variable', '', 'number', '', 'comment'],
			],
			[
				/^([\t ]*)((?:export\s)?)([^\t =][^=]*|)(=)/u,
				['', 'keyword', 'variable', { next: '@value', token: '' }],
			],
			[/.+/u, ''],
		],
		value: [
			[/^/u, { next: '@pop', token: '' }],
			[/#.*/u, 'comment'],
			[/"(?=.*")/u, { next: '@quoted', token: 'string' }],
			[/'.*'/u, 'string'],
			{ include: '@interpolation' },
			[/[^"#$']+|./u, ''],
		],
	},
	unicode: true,
};
