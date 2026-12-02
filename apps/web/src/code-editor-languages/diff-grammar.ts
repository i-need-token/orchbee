import type { languages } from 'monaco-editor/editor/editor.api';

/** Patches, whose lines each say by how they start what they are. */
export const DIFF_GRAMMAR: languages.IMonarchLanguage = {
	defaultToken: '',
	start: 'root',
	tokenizer: {
		root: [
			[/^(?:\*{15}|={67}|-{3})$/u, 'variable.separator'],
			[/^\d+(?:,\d+)*[acd]\d+(?:,\d+)*$/u, 'keyword.range'],
			// Monarch reads `@@` as one `@`.
			[/^(@{2}.*?@{2})(.*)/u, ['keyword.range', '']],
			[/^(?:-{3} .+ -{4}|\*{3} .+ \*{4})$/u, 'keyword.range'],
			[/^diff (?:--git a\/|-|\S+\s+\S).*/u, 'variable.header'],
			[/^(?:(?:-{3}|\*{3}) .+|={4} .+(?= - ))/u, 'markup.deleted.header'],
			[/^\+{3} .+| - .* ={4}$/u, 'markup.inserted.header'],
			[/^(?:\+.*|>(?: .*)?$)/u, 'markup.inserted'],
			[/^!.*/u, 'markup.changed'],
			[/^(?:-.*|<(?: .*)?$)/u, 'markup.deleted'],
			[/^#.*/u, 'comment'],
			[/.+/u, ''],
		],
	},
	unicode: true,
};
