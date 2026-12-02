import type { languages } from 'monaco-editor/editor/editor.api';

/**
 * The Markdown of prompts, instructions, agents and skills, whose first lines may be YAML between two
 * lines of dashes. Only the document's first line can open them, which only its first state knows.
 */
export const PROMPT_GRAMMAR: languages.IMonarchLanguage = {
	defaultToken: '',
	start: 'start',
	tokenizer: {
		// Only a rematch enters a language where the match is empty.
		body: [[/^/u, { next: '@markdown', nextEmbedded: 'markdown', token: '@rematch' }]],
		frontMatter: [
			// Monarch looks for where the YAML ends anywhere in a line, which the second anchor stops.
			[/^^(?:-{3,}|\.{3})[^\S\n]*$/u, { nextEmbedded: '@pop', switchTo: '@body', token: '' }],
		],
		// Nothing ends the text, though Monarch only embeds where something could.
		markdown: [[/(?!)/u, { nextEmbedded: '@pop', token: '' }]],
		start: [
			[/^-{3,}[^\S\n]*$/u, { next: '@frontMatter', nextEmbedded: 'yaml', token: '' }],
			[/^/u, { switchTo: '@body', token: '' }],
		],
	},
	unicode: true,
};
