import type { languages } from 'monaco-editor/editor/editor.api';

/** Lists of the paths a tool passes over, in which only a line's start makes it a comment. */
export const IGNORE_GRAMMAR: languages.IMonarchLanguage = {
	defaultToken: '',
	start: 'root',
	tokenizer: {
		root: [
			[/^#.*/u, 'comment'],
			[/.+/u, ''],
		],
	},
	unicode: true,
};
