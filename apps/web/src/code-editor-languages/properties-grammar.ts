import type { languages } from 'monaco-editor/editor/editor.api';

/**
 * INI files and Java's properties, as VS Code reads both: a key is the name before an equals sign, a
 * comment runs from `#` or `;` to its line's end, and a quoted string runs to its closing quote, on a
 * later line if need be.
 */
export const PROPERTIES_GRAMMAR: languages.IMonarchLanguage = {
	defaultToken: '',
	start: 'root',
	tokenizer: {
		double: [
			[/"/u, { next: '@pop', token: 'string' }],
			[/[^"]+/u, 'string'],
		],
		root: [
			[/[#;].*/u, 'comment'],
			[/([\w.-]+)(\s*)(=)/u, ['keyword', '', '']],
			[/^(\[)([^\]]*)(\])/u, 'type'],
			[/'/u, { next: '@single', token: 'string' }],
			[/"/u, { next: '@double', token: 'string' }],
			[/[^\s"#'.;=\w-]+|\s+|[\w.-]+|./u, ''],
		],
		single: [
			[/'/u, { next: '@pop', token: 'string' }],
			[/\\./u, 'string.escape'],
			[/[^'\\]+|\\/u, 'string'],
		],
	},
	unicode: true,
};
