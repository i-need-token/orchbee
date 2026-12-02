import type { languages } from 'monaco-editor/editor/editor.api';

/** What a rebase does, a line for each step, as Git hands it to its editor. */
export const GIT_REBASE_GRAMMAR: languages.IMonarchLanguage = {
	defaultToken: '',
	includeLF: true,
	start: 'root',
	tokenizer: {
		command: [[/\n|$/u, { next: '@pop', nextEmbedded: '@pop', token: '' }]],
		root: [
			[/^[^\S\n]*#.*/u, 'comment'],
			[
				/^([^\S\n]*)((?:drop|edit|fixup|pick|reword|squash|[deprs])(?=\s))([^\S\n]+)([\da-f]+)(?=\s)/u,
				['', 'key', '', 'constant'],
			],
			[
				/^([^\S\n]*)(exec|x)([^\S\n]+)(?=\S)/u,
				['', 'key', { next: '@command', nextEmbedded: 'shellscript', token: '' }],
			],
			[/^([^\S\n]*)(break|b)(?=[^\S\n]*$)/u, ['', 'key']],
			[/.+|\n/u, ''],
		],
	},
	unicode: true,
};
