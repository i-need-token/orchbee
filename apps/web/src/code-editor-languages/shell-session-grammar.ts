import type { languages } from 'monaco-editor/editor/editor.api';

/** A shell's session, whose lines after a prompt are the shell's and whose others are output. */
export const SHELL_SESSION_GRAMMAR: languages.IMonarchLanguage = {
	defaultToken: '',
	includeLF: true,
	start: 'root',
	tokenizer: {
		command: [[/\n|$/u, { next: '@pop', nextEmbedded: '@pop', token: '' }]],
		root: [
			[
				/^[^\S\n]{0,3}[\w/~()@\-[\]]*[#$%>][^\S\n]*(?=\S)/u,
				{ next: '@command', nextEmbedded: 'shellscript', token: '' },
			],
			[/.+|\n/u, ''],
		],
	},
	unicode: true,
};
