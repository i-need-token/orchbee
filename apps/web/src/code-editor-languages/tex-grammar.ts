import type { languages } from 'monaco-editor/editor/editor.api';

type Rule = languages.IMonarchLanguageRule;

/** LaTeX's environments whose text is mathematics. */
const MATH_ENVIRONMENTS =
	'(?:align|alignat|aligned|alignedat|array|bmatrix|cases|displaymath|eqnarray|equation|flalign|gather|gathered|math|matrix|multline|pmatrix|smallmatrix|split|subequations|vmatrix|Bmatrix|Vmatrix|xalignat|xxalignat)\\*?';

/** LaTeX's environments whose text is shown as it is written. */
const VERBATIM_ENVIRONMENTS =
	'(?:alltt|boxedverbatim|comment|fboxverbatim|lstlisting|spverbatim|[Vv]erbatim)\\*?';

/** What TeX and LaTeX both read: comments, commands, groups and mathematics. */
function texStates(latex: boolean): Record<string, Rule[]> {
	const text: Rule[] = [
		[/%.*/u, 'comment'],
		[/(`)(\\.)/u, ['', 'string.escape']],
		[/\$\$/u, { next: '@math.dollars', token: 'type' }],
		[/\$/u, { next: '@math.dollar', token: 'type' }],
		[/\\\(/u, { next: '@math.parenthesis', token: 'type' }],
		[/\\\[/u, { next: '@math.bracket', token: 'type' }],
		[/\\(?:[A-Za-z@]+|.)/u, 'keyword'],
		[/[^\s$%\\]+|\s+/u, ''],
	];
	const latexText: Rule[] = latex
		? [
				[
					new RegExp(`(\\\\begin)(\\{)(${MATH_ENVIRONMENTS})(\\})`, 'u'),
					['keyword', '', 'variable', { next: '@mathEnvironment.$3', token: '' }],
				],
				[
					new RegExp(`(\\\\begin)(\\{)(${VERBATIM_ENVIRONMENTS})(\\})`, 'u'),
					['keyword', '', 'variable', { next: '@verbatim.$3', token: '' }],
				],
				[
					/(\\begin)(\{)(minted)(\})((?:\[[^\]\n]*\])?)(\{)/u,
					['keyword', '', 'variable', '', '', { next: '@mintedLanguage', token: '' }],
				],
				[/(\\(?:begin|end))(\{)([^}\n]*)(\})/u, ['keyword', '', 'variable', '']],
				[
					/\\(?:documentclass|usepackage|RequirePackage|LoadClass)(?=\s*[[{])/u,
					{ next: '@package', token: 'keyword' },
				],
				[
					/(\\(?:(?:sub){0,2}section|(?:sub)?paragraph|chapter|part|addpart|addchap|addsec|minisec|frametitle)\*?)((?:\[[^\]\n]*\]){0,2})(\{)([^}\n]*)(\})/u,
					['keyword', '', '', 'type', ''],
				],
				[/(\\z?label)(\{)([^}\n]*)(\})/u, ['keyword', '', 'variable', '']],
				[
					/(\\(?:\w*[Rr]ef\*?|[A-Za-z]*[Cc]ite[A-Za-z]*\*?))((?:\[[^\]\n]*\]){0,2})(\{)([^}\n]*)(\})/u,
					['keyword', '', '', 'constant', ''],
				],
				[/(\\(?:url|href))(\{)([^}\n]*)(\})/u, ['keyword', '', 'string.link', '']],
				[/(\\(?:Verb|spverb|verb)\*?)([^\sA-Za-z*])(.*?)(\2|$)/u, ['keyword', '', '', '']],
				[/(\\(?:emph|textit))(\{)([^}\n]*)(\})/u, ['keyword', '', 'emphasis', '']],
				[/(\\textbf)(\{)([^}\n]*)(\})/u, ['keyword', '', 'strong', '']],
			]
		: [];
	return {
		math: [
			[/%.*/u, 'comment'],
			[/\$\$/u, { cases: { '$S2==dollars': { next: '@pop', token: 'type' }, '@default': 'type' } }],
			[/\$/u, { cases: { '$S2==dollar': { next: '@pop', token: 'type' }, '@default': 'type' } }],
			[
				/\\\)/u,
				{ cases: { '$S2==parenthesis': { next: '@pop', token: 'type' }, '@default': 'type' } },
			],
			[/\\\]/u, { cases: { '$S2==bracket': { next: '@pop', token: 'type' }, '@default': 'type' } }],
			[/\\\$/u, 'string.escape'],
			[/\\(?:[A-Za-z@]+|.)/u, 'keyword'],
			[/[^$%\\]+/u, 'type'],
		],
		mathEnvironment: [
			[/(\\begin)(\{)([^}\n]*)(\})/u, ['keyword', '', 'variable', '']],
			[
				/(\\end)(\{)([^}\n]*)(\})/u,
				{
					cases: {
						'$3==$S2': ['keyword', '', 'variable', { next: '@pop', token: '' }],
						'@default': ['keyword', '', 'variable', ''],
					},
				},
			],
			[/%.*/u, 'comment'],
			[/\\(?:[A-Za-z@]+|.)/u, 'keyword'],
			[/[^%\\]+/u, 'type'],
		],
		minted: [[/(?=\\end\{minted\})/u, { next: '@pop', nextEmbedded: '@pop', token: '' }]],
		mintedLanguage: [
			[/[^}\n]*(?=\})/u, { switchTo: '@mintedOpen.$0', token: 'variable' }],
			[/(?=.)/u, { next: '@pop', token: '' }],
		],
		mintedOpen: [[/\}/u, { switchTo: '@minted', nextEmbedded: '$S2', token: '' }]],
		options: [
			[/\]/u, { next: '@pop', token: '' }],
			[/[^\],=]+/u, 'variable'],
			[/[,=]/u, ''],
		],
		// What a document's class or a package is, and its options.
		package: [
			[/\s+/u, ''],
			[/\[/u, { next: '@options', token: '' }],
			[/(\{)([^}\n]*)(\})/u, ['', 'type', { next: '@pop', token: '' }]],
			[/(?=.)/u, { next: '@pop', token: '' }],
		],
		root: [...latexText, ...text],
		verbatim: [
			[
				/(\\end)(\{)([^}\n]*)(\})/u,
				{
					cases: {
						'$3==$S2': ['keyword', '', 'variable', { next: '@pop', token: '' }],
						'@default': ['', '', '', ''],
					},
				},
			],
			[/[^\\]+|\\/u, ''],
		],
	};
}

/** Plain TeX, whose files are packages and classes. */
export const TEX_GRAMMAR: languages.IMonarchLanguage = {
	defaultToken: '',
	start: 'root',
	tokenizer: texStates(false),
	unicode: true,
};

/** LaTeX documents, whose environments, sections and references TeX does not know. */
export const LATEX_GRAMMAR: languages.IMonarchLanguage = {
	defaultToken: '',
	start: 'root',
	tokenizer: texStates(true),
	unicode: true,
};
