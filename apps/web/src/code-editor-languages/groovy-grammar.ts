import type { languages } from 'monaco-editor/editor/editor.api';

/**
 * Groovy. A slash starts a regular expression where a value can start, which the states that follow
 * a value or an operator tell; a double-quoted string holds `$name` and `${…}`.
 */
export const GROOVY_GRAMMAR: languages.IMonarchLanguage = {
	defaultToken: '',
	keywords: (
		'abstract as assert break case catch class const continue def default do else enum ' +
		'extends false final finally for goto if implements instanceof interface native new null ' +
		'private protected public record return sealed static strictfp super switch synchronized ' +
		'this throw throws trait transient true try var volatile while yield'
	).split(' '),
	start: 'root',
	tokenizer: {
		afterValue: [
			[/\s+/u, ''],
			{ include: '@comments' },
			[/(?=\/)/u, { switchTo: '@operator', token: '' }],
			[/(?=.)/u, { next: '@pop', token: '' }],
		],
		closureParameters: [
			[/->/u, { next: '@pop', token: '' }],
			[/[A-Z_a-z]\w*/u, 'variable'],
			[/[\s,]+/u, ''],
		],
		comment: [
			[/[^*]+/u, 'comment'],
			[/\*\//u, { next: '@pop', token: 'comment' }],
			[/\*/u, 'comment'],
		],
		comments: [
			[/\/\/.*/u, 'comment'],
			[/\/\*/u, { next: '@comment', token: 'comment' }],
		],
		dollarSlashy: [
			[/\/\$/u, { next: '@pop', token: 'regexp' }],
			[/\$(?:\$|\/)/u, 'regexp.escape'],
			{ include: '@interpolations' },
			[/[^$/]+|./u, 'regexp'],
		],
		double: [
			[/"/u, { next: '@pop', token: 'string' }],
			[/^/u, { next: '@pop', token: '' }],
			{ include: '@escapes' },
			{ include: '@interpolations' },
			[/[^"$\\]+|./u, 'string'],
		],
		escapes: [[/\\(?:u[\dA-Fa-f]{4}|[0-7]{1,3}|.|$)/u, 'string.escape']],
		// What `${…}` holds keeps the color of text, as in VS Code, up to the brace that ends it.
		interpolation: [
			[/\}/u, { next: '@pop', token: 'keyword' }],
			[/\{/u, { next: '@nested', token: '' }],
			[/[^{}]+/u, ''],
		],
		interpolations: [
			[/\$\{/u, { next: '@interpolation', token: 'keyword' }],
			[/\$[A-Z_a-z]\w*/u, { next: '@properties', token: 'variable' }],
		],
		nested: [
			[/\}/u, { next: '@pop', token: '' }],
			[/\{/u, { next: '@nested', token: '' }],
			[/[^{}]+/u, ''],
		],
		operator: [
			[/\s+/u, ''],
			[/\/=?/u, { next: '@pop', token: '' }],
		],
		properties: [
			[/(\.)([A-Z_a-z]\w*)/u, ['keyword', 'variable']],
			[/(?=.|$)/u, { next: '@pop', token: '' }],
		],
		root: [[/^#!.*/u, 'comment'], { include: '@code' }],
		code: [
			[/\s+/u, ''],
			{ include: '@comments' },
			[/(import|package)(\s+)((?:static\s+)?[\w.*]+)/u, 'keyword'],
			[/(def)(\s+)([A-Z_a-z]\w*)(?!\w|\s*\()/u, ['keyword', '', 'variable']],
			[/(class|enum|interface|record|trait)(\s+)([A-Z_a-z]\w*)/u, ['keyword', '', 'type']],
			[/(new)(\s+)([\w.]+)/u, ['keyword', '', 'type']],
			[/(\{)(?=[\s\w,]*->)/u, { next: '@closureParameters', token: '' }],
			[/'''/u, { next: '@tripleSingle', token: 'string' }],
			[/"""/u, { next: '@tripleDouble', token: 'string' }],
			[/'/u, { next: '@single', token: 'string' }],
			[/"/u, { next: '@double', token: 'string' }],
			[/\$\//u, { next: '@dollarSlashy', token: 'regexp' }],
			[/\/(?![*/])/u, { next: '@slashy', token: 'regexp' }],
			[/@[A-Z_a-z][\w.]*/u, 'type'],
			[
				/(?:0[Xx][\dA-Fa-f_]+|0[Bb][01_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[Ee][+-]?\d+)?)[DFGILdfgil]?/u,
				{ next: '@afterValue', token: 'number' },
			],
			[/(?:boolean|byte|char|double|float|int|long|short|void)\b/u, 'type'],
			[/[A-Z][\dA-Z_]+\b/u, { next: '@afterValue', token: 'constant' }],
			[/[A-Z]\w*/u, { next: '@afterValue', token: 'type' }],
			[
				/[$A-Z_a-z][\w$]*/u,
				{ cases: { '@keywords': 'keyword', '@default': { next: '@afterValue', token: '' } } },
			],
			[/[)\]}]/u, { next: '@afterValue', token: '' }],
			[/[^\s\w"'$/@]+|./u, ''],
		],
		single: [
			[/'/u, { next: '@pop', token: 'string' }],
			[/^/u, { next: '@pop', token: '' }],
			{ include: '@escapes' },
			[/[^'\\]+|./u, 'string'],
		],
		slashy: [
			[/\//u, { next: '@pop', token: 'regexp' }],
			[/\\\//u, 'regexp.escape'],
			{ include: '@interpolations' },
			[/[^$/\\]+|./u, 'regexp'],
		],
		tripleDouble: [
			[/"""/u, { next: '@pop', token: 'string' }],
			{ include: '@escapes' },
			{ include: '@interpolations' },
			[/[^"$\\]+|./u, 'string'],
		],
		tripleSingle: [
			[/'''/u, { next: '@pop', token: 'string' }],
			{ include: '@escapes' },
			[/[^'\\]+|./u, 'string'],
		],
	},
	unicode: true,
};
