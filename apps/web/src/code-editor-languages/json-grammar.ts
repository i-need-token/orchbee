import type { languages } from 'monaco-editor/editor/editor.api';

/**
 * JSON and the languages VS Code keeps beside it, which are JSON with comments. A string is a key when
 * a colon follows it on its line, and ends with its line at the latest.
 */
export const JSON_GRAMMAR: languages.IMonarchLanguage = {
	defaultToken: '',
	start: 'root',
	tokenizer: {
		comment: [
			[/[^*]+/u, 'comment.block'],
			[/\*\//u, { next: '@pop', token: 'comment.block' }],
			[/\*/u, 'comment.block'],
		],
		escapes: [
			[/^/u, { next: '@pop', token: '' }],
			[/\\(?:["\\/bfnrt]|u[\dA-Fa-f]{4})/u, 'string.escape'],
			[/\\.?/u, 'invalid'],
		],
		key: [
			{ include: '@escapes' },
			[/[^"\\]+/u, 'string.key'],
			[/"/u, { next: '@pop', token: 'string.key' }],
		],
		root: [
			[/\s+/u, ''],
			[/\/\*/u, { next: '@comment', token: 'comment.block' }],
			[/\/\/.*/u, 'comment.line'],
			[/"(?=(?:[^"\\]|\\.)*"\s*:)/u, { next: '@key', token: 'string.key' }],
			[/"/u, { next: '@value', token: 'string.value' }],
			[/-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[Ee][+-]?\d+)?/u, 'number'],
			[/(?:false|null|true)\b/u, 'keyword'],
			[/[{}]/u, 'delimiter.bracket'],
			[/[[\]]/u, 'delimiter.array'],
			[/:/u, 'delimiter.colon'],
			[/,/u, 'delimiter.comma'],
			[/\w+|./u, ''],
		],
		value: [
			{ include: '@escapes' },
			[/[^"\\]+/u, 'string.value'],
			[/"/u, { next: '@pop', token: 'string.value' }],
		],
	},
	tokenPostfix: '.json',
	unicode: true,
};
