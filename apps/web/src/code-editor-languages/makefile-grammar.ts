import type { languages } from 'monaco-editor/editor/editor.api';

/**
 * Makefiles. A line is a recipe's after its tab, and otherwise an assignment, a directive or a rule's
 * targets and what they need; a backslash at its end joins the next line to it. Rules see a line's
 * break as a character, so that a line's end can close what it ends.
 */
export const MAKEFILE_GRAMMAR: languages.IMonarchLanguage = {
	defaultToken: '',
	functions: (
		'abspath addprefix addsuffix and basename call dir error eval file filter filter-out ' +
		'findstring firstword flavor foreach guile if info intcmp join lastword let notdir or ' +
		'origin patsubst realpath shell sort strip subst suffix value warning wildcard word ' +
		'wordlist words'
	).split(' '),
	includeLF: true,
	start: 'root',
	tokenizer: {
		assignment: [
			[/(?:[!+?]|:{0,3})=/u, { switchTo: '@line', token: '' }],
			{ include: '@references' },
			[/[^\s!$+:=?]+/u, 'variable'],
			[/./u, ''],
		],
		// A call's text, up to the parenthesis or brace that the state carries.
		call: [
			{ include: '@referenceEnd' },
			[/\(/u, { cases: { '$S2==)': { next: '@group.)', token: 'string' }, '@default': 'string' } }],
			[/\{/u, { cases: { '$S2==}': { next: '@group.}', token: 'string' }, '@default': 'string' } }],
			{ include: '@references' },
			[/[^$(){}\\\n]+|./u, 'string'],
		],
		comment: [
			[/\\\n/u, 'string.escape'],
			[/\n/u, { next: '@pop', token: '' }],
			[/[^\\\n]+|\\/u, 'comment'],
		],
		define: [
			[/[^\S\n]+/u, ''],
			[/[^\s!$+:=?]+/u, { switchTo: '@line', token: 'variable' }],
			[/(?=.|\n)/u, { switchTo: '@line', token: '' }],
		],
		group: [{ include: '@call' }],
		// What remains of a line.
		line: [
			[/\\\n/u, 'string.escape'],
			[/\n/u, { next: '@pop', token: '' }],
			[/\\[#\\]/u, ''],
			[/#/u, { switchTo: '@comment', token: 'comment' }],
			{ include: '@references' },
			[/[^#$\\\n]+|./u, ''],
		],
		recipe: [
			[/\\\n/u, 'string.escape'],
			[/\n/u, { next: '@pop', token: '' }],
			{ include: '@references' },
			[/[^$\\\n]+|./u, ''],
		],
		recipeStart: [
			[/[+@-]+/u, { switchTo: '@recipe', token: 'keyword' }],
			[/[^\S\n]+/u, ''],
			[/(?=.|\n)/u, { switchTo: '@recipe', token: '' }],
		],
		reference: [
			{ include: '@referenceEnd' },
			[/[%*+<?@^|][DF]?(?=[)}])/u, 'keyword'],
			[
				/[a-z-]+(?=\s)/u,
				{ cases: { '@functions': { switchTo: '@call.$S2', token: '' }, '@default': 'variable' } },
			],
			{ include: '@references' },
			[/[^$)}\\\n]+|./u, 'variable'],
		],
		referenceEnd: [
			[/\\\n/u, 'string.escape'],
			[/\n/u, { next: '@pop', token: '@rematch' }],
			[/[)}]/u, { cases: { '$0==$S2': { next: '@pop', token: 'string' }, '@default': 'string' } }],
		],
		references: [
			[/\$\(/u, { next: '@reference.)', token: 'string' }],
			[/\$\{/u, { next: '@reference.}', token: 'string' }],
			[/\$[$%*+<?@^|]/u, 'keyword'],
			[/\$\w/u, 'variable'],
		],
		root: [
			[/^\t/u, { next: '@recipeStart', token: '' }],
			[/^(?=.|\n)/u, { next: '@statement', token: '' }],
			[/./u, ''],
		],
		statement: [
			[/\n/u, { next: '@pop', token: '' }],
			[/[^\S\n]+/u, ''],
			[/#/u, { switchTo: '@comment', token: 'comment' }],
			[/define(?=\s)/u, { switchTo: '@define', token: 'keyword' }],
			[/if(?:n?def)(?=\s)/u, { switchTo: '@define', token: 'keyword' }],
			[
				/(?:else(?:[^\S\n]+ifn?(?:def|eq))?|endef|endif|ifn?eq|[s-]?include|undefine|vpath)(?![^\s(])/u,
				{ switchTo: '@line', token: 'keyword' },
			],
			[/(?:export|override|private|unexport)(?![^\s])/u, 'keyword'],
			[/(?=[^\n#:=]*(?:[!+?]|:{0,3})=)/u, { switchTo: '@assignment', token: '' }],
			[/(?=.)/u, { switchTo: '@line', token: '' }],
		],
	},
	unicode: true,
};
