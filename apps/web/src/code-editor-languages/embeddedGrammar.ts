import type { languages } from 'monaco-editor/editor/editor.api';

/** The grammar of a language whose text is all of the language `id`. */
export function embeddedGrammar(id: string): languages.IMonarchLanguage {
	return {
		defaultToken: '',
		start: 'root',
		tokenizer: {
			// Only a rematch enters a language where the match is empty.
			root: [[/^/u, { next: '@text', nextEmbedded: id, token: '@rematch' }]],
			// Nothing ends the text, though Monarch only embeds where something could.
			text: [[/(?!)/u, { nextEmbedded: '@pop', token: '' }]],
		},
		unicode: true,
	};
}
