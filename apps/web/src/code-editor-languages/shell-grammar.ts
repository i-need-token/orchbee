import type { languages } from 'monaco-editor/editor/editor.api';

/**
 * Shell scripts. A command starts where a statement may: its first word, then its arguments, which end
 * with the line unless a backslash does. Rules see a line's break as a character, so that a line's end
 * can close what it ends. A here-document's body starts on the line after the one that names it.
 */
export const SHELL_GRAMMAR: languages.IMonarchLanguage = {
	defaultToken: '',
	includeLF: true,
	start: 'root',
	tokenizer: {
		ansiQuoted: [
			[/[^'\\]+/u, 'string'],
			[/\\(?:.|\n)/u, 'string.escape'],
			[/'/u, { next: '@pop', token: 'string' }],
		],
		arguments: [
			[/\n/u, { next: '@pop', token: '' }],
			[/([^\S\n]+)(#.*)/u, ['', 'comment']],
			{ include: '@hereDocuments' },
			[/[&;|)]/u, { next: '@pop', token: '@rematch' }],
			{ include: '@words' },
		],
		arithmetic: [[/\)\)/u, { next: '@pop', token: '' }], { include: '@arithmeticParts' }],
		arithmeticGroup: [[/\)/u, { next: '@pop', token: '' }], { include: '@arithmeticParts' }],
		arithmeticParts: [
			[/\(/u, { next: '@arithmeticGroup', token: '' }],
			[/0[Xx][\dA-Fa-f]+|\d+#[\w@]+|\d+/u, 'number'],
			[/[A-Za-z_]\w*/u, 'variable'],
			{ include: '@pieces' },
			[/./u, ''],
		],
		array: [
			[/\)/u, { next: '@pop', token: '' }],
			[/(\s+)(#.*)/u, ['', 'comment']],
			[/\s+/u, ''],
			[/(\[)([^\]\n]*)(\])(=)/u, ['', 'attribute.name', '', '']],
			[/\(/u, { next: '@array', token: '' }],
			{ include: '@pieces' },
			[/[^\s()$`"'\\[]+/u, 'string'],
		],
		backquoted: [
			[/`/u, { next: '@pop', token: 'string' }],
			[/\\(?:.|\n)/u, 'string.escape'],
			{ include: '@quotes' },
			{ include: '@parameters' },
		],
		bracketTest: [[/\]/u, { next: '@pop', token: '' }], { include: '@testParts' }],
		caseBody: [
			[/\s+/u, ''],
			[/#.*/u, 'comment'],
			[/esac(?![\w-])/u, { next: '@pop', token: 'keyword' }],
			// The parenthesis that ends a pattern pairs with none.
			[/\)/u, { next: '@caseCommands', token: 'delimiter.string' }],
			[/[(|]/u, 'delimiter.string'],
			{ include: '@pieces' },
			[/[^\s|()$`"'\\]+/u, 'string'],
		],
		caseCommands: [
			[/;;&?|;&/u, { next: '@pop', token: '' }],
			[/esac(?![\w-])/u, { next: '@pop', token: '@rematch' }],
			{ include: '@root' },
		],
		caseWord: [
			[/\s+/u, ''],
			[/in(?![\w-])/u, { switchTo: '@caseBody', token: 'keyword' }],
			{ include: '@pieces' },
			[/[^\s$`"'\\]+/u, 'string'],
		],
		command: [
			[/\n/u, { next: '@pop', token: '' }],
			[/(?=[\s<>])/u, { switchTo: '@arguments', token: '' }],
			[/(?=[&;|)])/u, { next: '@pop', token: '' }],
			{ include: '@pieces' },
			[/[^\s;&|()<>$`"'\\]+/u, ''],
		],
		declaration: [
			[/\n/u, { next: '@pop', token: '' }],
			[/([^\S\n]+)(#.*)/u, ['', 'comment']],
			[/([A-Za-z_][\w-]*)((?:\[[^\]\n]*\])?\+?=)/u, ['variable', { next: '@value', token: '' }]],
			[/([^\S\n]+)([+-]\w+)/u, ['', 'keyword']],
			[/[^\S\n]+/u, ''],
			[/[A-Za-z_]\w*/u, 'variable'],
			[/[&;|)]/u, { next: '@pop', token: '@rematch' }],
			{ include: '@pieces' },
		],
		doubleQuoted: [
			[/"/u, { next: '@pop', token: 'string' }],
			[/\\[$`"\\\n]/u, 'string.escape'],
			{ include: '@parameters' },
			[/`/u, { next: '@backquoted', token: 'string' }],
			[/[^"$`\\]+|[$\\]/u, 'string'],
		],
		forHead: [
			[/\(\(/u, { switchTo: '@arithmetic', token: '' }],
			[/in(?![\w-])/u, { switchTo: '@arguments', token: 'keyword' }],
			[/[A-Za-z_]\w*/u, 'variable'],
			[/[^\S\n]+/u, ''],
			[/[;\n]/u, { next: '@pop', token: '' }],
		],
		hereDocument: [
			{ include: '@hereDocumentEnd' },
			[/\\[$`\\\n]/u, 'string.escape'],
			{ include: '@parameters' },
			[/`/u, { next: '@backquoted', token: 'string' }],
			[/[^$`\\]+|[$\\]/u, 'string'],
		],
		hereDocumentEnd: [
			[
				/^(\t*)([\w-]+)(?=\n|$)/u,
				{ cases: { '$2==$S2': { next: '@pop', token: '' }, '@default': 'string' } },
			],
		],
		// The rest of the line that names a here-document, whose body starts after it.
		hereDocumentLine: [
			[/\n/u, { switchTo: '@$S2.$S3', token: '' }],
			[/([^\S\n]+)(#.*)/u, ['', 'comment']],
			[/([&;|]+\s*)([^\s;&|()<>$`"'\\]*)/u, ''],
			[/\)/u, ''],
			{ include: '@words' },
		],
		hereDocuments: [
			[
				/(<<-?)([^\S\n]*)(["'])([\w-]+)(\3)/u,
				['', '', '', '', { next: '@hereDocumentLine.rawHereDocument.$4', token: '' }],
			],
			[
				/(<<-?)([^\S\n]*)(\\)([\w-]+)/u,
				['', '', '', { next: '@hereDocumentLine.rawHereDocument.$4', token: '' }],
			],
			[
				/(<<-?)([^\S\n]*)([\w-]+)/u,
				['', '', { next: '@hereDocumentLine.hereDocument.$3', token: '' }],
			],
		],
		parameter: [
			[/\}/u, { next: '@pop', token: 'variable' }],
			[/[!#](?=[\w@*])/u, ''],
			[/[A-Za-z_]\w*|\d+|[!#$*?@-]/u, { switchTo: '@parameterRest', token: 'variable' }],
			[/./u, 'string'],
		],
		parameterRest: [
			[/\}/u, { next: '@pop', token: 'variable' }],
			[/[[\]#%/:,^@*=?+-]/u, ''],
			{ include: '@pieces' },
			[/[^}[\]#%/:,^@*=?+$`"'\\-]+/u, 'string'],
		],
		parameters: [
			[/\$\(\(/u, { next: '@arithmetic', token: '' }],
			[/\$\(/u, { next: '@substitution', token: '' }],
			[/\$\{/u, { next: '@parameter', token: 'variable' }],
			[/\$(?:[A-Za-z_]\w*|[\d!#$*?_@-])/u, 'variable'],
		],
		// What a word holds besides its plain text.
		pieces: [
			[/\\(?:.|\n)/u, 'string.escape'],
			{ include: '@quotes' },
			{ include: '@parameters' },
			[/`/u, { next: '@backquoted', token: 'string' }],
		],
		quotes: [
			[/\$?"/u, { next: '@doubleQuoted', token: 'string' }],
			[/\$'/u, { next: '@ansiQuoted', token: 'string' }],
			[/'/u, { next: '@singleQuoted', token: 'string' }],
		],
		rawHereDocument: [{ include: '@hereDocumentEnd' }, [/.+|\n/u, 'string']],
		root: [
			[/\s+/u, ''],
			[/#.*/u, 'comment'],
			[
				/(?:do|done|elif|else|esac|fi|if|then|until|while)(?![^\s;&|()<>])/u,
				{
					cases: {
						'done|esac|fi': { next: '@arguments', token: 'keyword' },
						'@default': 'keyword',
					},
				},
			],
			[/(?:for|select)(?=\s)/u, { next: '@forHead', token: 'keyword' }],
			[/case(?=\s)/u, { next: '@caseWord', token: 'keyword' }],
			[/(function)([^\S\n]+)([^\s(){};&|]+)((?:[^\S\n]*\([^\S\n]*\))?)/u, ['keyword', '', '', '']],
			[/(?:break|continue|return)(?![^\s;&|()<>])/u, { next: '@arguments', token: 'keyword' }],
			[
				/(?:alias|declare|export|local|readonly|typeset)(?![^\s;&|()<>])/u,
				{ next: '@declaration', token: 'keyword' },
			],
			[/([A-Za-z_]\w*)((?:\[[^\]\n]*\])?\+?=)/u, ['variable', { next: '@value', token: '' }]],
			[/[^\s;&|()<>$`"'\\=]+[^\S\n]*\([^\S\n]*\)/u, ''],
			[/\[\[(?=\s)/u, { next: '@test', token: '' }],
			[/\[(?=\s)/u, { next: '@bracketTest', token: '' }],
			[/\(\(/u, { next: '@arithmetic', token: '' }],
			[/\(/u, { next: '@subshell', token: '' }],
			[/[{}!](?![^\s;&|()<>])/u, ''],
			[/[&;|)]+/u, ''],
			[/(?=[<>])/u, { next: '@arguments', token: '' }],
			[/(?=.)/u, { next: '@command', token: '' }],
		],
		singleQuoted: [
			[/[^']+/u, 'string'],
			[/'/u, { next: '@pop', token: 'string' }],
		],
		subshell: [[/\)/u, { next: '@pop', token: '' }], { include: '@root' }],
		substitution: [[/\)/u, { next: '@pop', token: '' }], { include: '@root' }],
		test: [[/\]\]/u, { next: '@pop', token: '' }], { include: '@testParts' }],
		testParts: [
			[/-[A-Za-z]+(?=\s)/u, ''],
			[/\d+(?=\s)/u, 'number'],
			{ include: '@pieces' },
			[/[^\s$`"'\\\]]+|\s+|\]/u, ''],
		],
		value: [
			[/\(/u, { switchTo: '@array', token: '' }],
			[/(?=[\s;&|)])/u, { next: '@pop', token: '' }],
			[/\d+(?=[\s;&|)]|$)/u, 'number'],
			{ include: '@pieces' },
			[/[^\s;&|()$`"'\\]+|./u, 'string'],
		],
		words: [
			[/([^\S\n]+)(--?[A-Za-z?][\w?-]*)/u, ['', 'keyword']],
			[/([^\S\n]+)(\d+)(?=[\s;&|)]|$)/u, ['', 'number']],
			[/[^\S\n]+/u, ''],
			[/[<>]\(/u, { next: '@substitution', token: '' }],
			[/<<<|&>>?|\d*[<>](?:[&>|]\d*-?)?/u, ''],
			[/\(/u, { next: '@array', token: '' }],
			{ include: '@pieces' },
			[/[^\s;&|()<>$`"'\\]+/u, 'string'],
		],
	},
	unicode: true,
};
