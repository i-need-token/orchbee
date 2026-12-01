import type { languages } from 'monaco-editor/editor/editor.api';

/**
 * Pug templates. A line is one element, statement or line of text, and its indentation says what it
 * belongs to: a comment and an element that ends with a dot own every line indented deeper than they
 * are, which their states carry the indentation of to tell. Code is JavaScript.
 */
export const PUG_GRAMMAR: languages.IMonarchLanguage = {
	defaultToken: '',
	includeLF: true,
	start: 'root',
	tokenizer: {
		attributeValue: [
			[/(?=[,)])/u, { next: '@pop', token: '' }],
			// A name with a value after white space is the next attribute.
			[/\s+(?=[^\s=,()'"!]+\s*!?=[^=])/u, { next: '@pop', token: '' }],
			{ include: '@expression' },
		],
		attributes: [
			[/\)/u, { next: '@pop', token: '' }],
			[/!?=/u, { next: '@attributeValue', token: '' }],
			[/"[^"]*"|'[^']*'|[^\s=,()'"!]+/u, 'attribute.name'],
			[/[\s,]+/u, ''],
		],
		code: [[/(?=\n)|$/u, { next: '@pop', nextEmbedded: '@pop', token: '' }]],
		comment: [
			[/^(?!$S2\s+\S)(?=[^\S\n]*\S)/u, { next: '@pop', token: '' }],
			[/.+|\n/u, 'comment'],
		],
		element: [
			[/\n/u, { next: '@pop', token: '' }],
			[/[#.][\w-]+/u, 'tag'],
			[/(?:&attributes)?\(/u, { next: '@attributes', token: '' }],
			[/!?=/u, { next: '@code', nextEmbedded: 'javascript', token: '' }],
			[/(:\s+)([\w-]+)/u, ['', 'tag']],
			[/\.(?=[^\S\n]*(?:\n|$))/u, { switchTo: '@textBlock.$S2', token: 'keyword' }],
			[/\//u, ''],
			[/[^\S\n]+/u, { switchTo: '@text', token: '' }],
			{ include: '@texts' },
		],
		embedded: [[/^(?!$S2\s+\S)(?=[^\S\n]*\S)/u, { next: '@pop', nextEmbedded: '@pop', token: '' }]],
		expression: [
			[/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/u, 'string'],
			[/`/u, { next: '@template', token: 'string' }],
			[/\d+(?:\.\d+)?/u, 'number'],
			[/(?:false|function|new|null|true|typeof|undefined)\b/u, 'keyword'],
			[/[([{]/u, { next: '@group', token: '' }],
			[/[\w$]+|\s+|[^\s\w]/u, ''],
		],
		group: [[/[)\]}]/u, { next: '@pop', token: '' }], { include: '@expression' }],
		inlineElement: [
			[/\]/u, { next: '@pop', token: '' }],
			[/[#.][\w-]+/u, 'tag'],
			[/\(/u, { next: '@attributes', token: '' }],
			[/[^\S\n]+|!?=/u, { switchTo: '@inlineText', token: '' }],
			[/\n/u, ''],
		],
		inlineText: [
			[/\]/u, { next: '@pop', token: '' }],
			{ include: '@interpolations' },
			[/[^#!\]]+|./u, ''],
		],
		interpolation: [[/\}/u, { next: '@pop', nextEmbedded: '@pop', token: 'string' }]],
		interpolations: [
			[/\\[#!]/u, ''],
			[/[#!]\{/u, { next: '@interpolation', nextEmbedded: 'javascript', token: 'string' }],
			[/(#\[)([\w-]*)/u, ['', { next: '@inlineElement', token: 'tag' }]],
		],
		keptComment: [
			[/^(?!$S2\s+\S)(?=[^\S\n]*\S)/u, { next: '@pop', token: '' }],
			[/.+|\n/u, 'string'],
		],
		// A mixin's parentheses hold its arguments.
		mixin: [[/\(/u, { next: '@group', token: '' }], { include: '@element' }],
		root: [
			[/^([^\S\n]*)(\/\/-.*)/u, ['', { next: '@comment.$1', token: 'comment' }]],
			// A comment that the page keeps has the color of text.
			[/^([^\S\n]*)(\/\/.*)/u, ['', { next: '@keptComment.$1', token: 'string' }]],
			[/^[^\S\n]*doctype\b.*/u, 'comment'],
			[/^([^\S\n]*)(\|)/u, ['', { next: '@text', token: '' }]],
			[/^[^\S\n]*(?=<)/u, { next: '@text', token: '' }],
			[/^([^\S\n]*)(-|!?=)/u, ['', { next: '@code', nextEmbedded: 'javascript', token: '' }]],
			[
				/^([^\S\n]*)(case|default|each|else(?:[^\S\n]+if)?|for|if|unless|when|while)(?![\w(.#=-])/u,
				['', { next: '@code', nextEmbedded: 'javascript', token: 'keyword' }],
			],
			[/^([^\S\n]*)(extends|include)((?::[\w-]+)?)([^\n]*)/u, ['', 'keyword', '', 'string']],
			[
				/^([^\S\n]*)(append|block|prepend)(?![\w(.#=-])((?:[^\S\n]+(?:append|prepend)\b)?)([^\n]*)/u,
				['', 'keyword', 'keyword', ''],
			],
			[/^([^\S\n]*)(mixin)([^\S\n]+[\w-]+)/u, ['', 'keyword', { next: '@mixin.$1', token: '' }]],
			[/^([^\S\n]*)(\+[\w-]+)/u, ['', { next: '@mixin.$1', token: '' }]],
			[/^([^\S\n]*)(:[\w-]+)([^\n]*\n)/u, ['', 'keyword', { next: '@textBlock.$1', token: '' }]],
			[
				/^([^\S\n]*)(script|style)((?:\([^)\n]*\))?)(\.[^\S\n]*)(?=\n)/u,
				{
					cases: {
						'$2==style': ['', 'tag', '', { next: '@embedded.$1', nextEmbedded: 'css', token: '' }],
						'@default': [
							'',
							'tag',
							'',
							{ next: '@embedded.$1', nextEmbedded: 'javascript', token: '' },
						],
					},
				},
			],
			[/^([^\S\n]*)([\w-]+(?::[\w-]+)*)/u, ['', { next: '@element.$1', token: 'tag' }]],
			[/^([^\S\n]*)([#.][\w-]+)/u, ['', { next: '@element.$1', token: 'tag' }]],
			[/\s+|./u, ''],
		],
		template: [
			[/`/u, { next: '@pop', token: 'string' }],
			[/[^`]+/u, 'string'],
		],
		text: [[/\n/u, { next: '@pop', token: '' }], { include: '@texts' }],
		textBlock: [
			[/^(?!$S2\s+\S)(?=[^\S\n]*\S)/u, { next: '@pop', token: '' }],
			[/[^\S\n]*\n/u, ''],
			[/(?=.)/u, { next: '@text', token: '' }],
		],
		texts: [{ include: '@interpolations' }, [/[^#!\\\n]+|./u, '']],
	},
	unicode: true,
};
