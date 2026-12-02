import type { languages } from 'monaco-editor/editor/editor.api';

/**
 * Raku. A variable is its sigil, an optional twigil and a name that may hold hyphens; a
 * double-quoted string holds variables; Pod blocks are documentation. Numbers keep the color of text,
 * as in VS Code.
 */
export const RAKU_GRAMMAR: languages.IMonarchLanguage = {
	declarations: (
		'class constant enum grammar has knowhow method module multi my our package proto regex ' +
		'role rule sub submethod subset state token unit'
	).split(' '),
	defaultToken: '',
	keywords: (
		'BEGIN CATCH CHECK CONTROL END ENTER FIRST INIT KEEP LAST LEAVE NEXT POST PRE QUIT UNDO ' +
		'does but default die do else elsif fail False for gather given if import is last let ' +
		'loop need next Nil once orwith redo repeat require return rw self start supply take ' +
		'temp True try unless until use when whenever where while with without react'
	).split(' '),
	start: 'root',
	tokenizer: {
		comment: [
			[/[^()[\]{}]+/u, 'comment'],
			[/[([{]/u, { next: '@comment', token: 'comment' }],
			[/[)\]}]/u, { next: '@pop', token: 'comment' }],
		],
		double: [
			[/"/u, { next: '@pop', token: 'string' }],
			[/\\./u, 'string.escape'],
			[/[$@%&][!*:=?^~]?[A-Za-z_][\w'-]*(?<![-'])/u, 'variable'],
			[/[^"$@%&\\]+|./u, 'string'],
		],
		pod: [
			[/^=end\b.*/u, { next: '@pop', token: 'comment' }],
			[/.+/u, 'comment'],
		],
		root: [
			[/^=begin\b.*/u, { next: '@pod', token: 'comment' }],
			[/^=\w.*/u, 'comment'],
			[/#`[([{]/u, { next: '@comment', token: 'comment' }],
			[/#.*/u, 'comment'],
			[/"/u, { next: '@double', token: 'string' }],
			[/'/u, { next: '@single', token: 'string' }],
			[/[「｢]/u, { next: '@corner', token: 'string' }],
			[/[$@%&][!*:=?^~]?[A-Za-z_][\w'-]*(?<![-'])/u, 'variable'],
			[/(class|grammar|module|package|role)(\s+)([A-Za-z_][\w:'-]*)/u, ['keyword', '', 'type']],
			[
				/[A-Za-z_][\w'-]*(?<![-'])/u,
				{
					cases: {
						'@declarations': 'keyword',
						'@keywords': 'keyword',
						'@default': '',
					},
				},
			],
			[/[^\s\w"'#$@%&「｢]+|\s+|./u, ''],
		],
		corner: [
			[/[」｣]/u, { next: '@pop', token: 'string' }],
			[/[^」｣]+/u, 'string'],
		],
		single: [
			[/'/u, { next: '@pop', token: 'string' }],
			[/\\['\\]/u, 'string.escape'],
			[/[^'\\]+|./u, 'string'],
		],
	},
	unicode: true,
};
