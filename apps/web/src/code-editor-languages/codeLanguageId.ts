import type { languages } from 'monaco-editor/editor/editor.api';

import { SHELL_SESSION_LANGUAGE_ID } from './language-ids';

/**
 * The names that highlight.js, which colors code blocks in VS Code's Markdown preview, gives a language
 * beyond the identity, names and file name endings that the language itself declares.
 */
const CODE_LANGUAGE_IDS: ReadonlyMap<string, string> = new Map([
	['arduino', 'cpp'],
	['aspectj', 'java'],
	['clojure-repl', 'clojure'],
	['console', SHELL_SESSION_LANGUAGE_ID],
	['craftcms', 'twig'],
	['delphi', 'pascal'],
	['dfm', 'pascal'],
	['django', 'twig'],
	['dos', 'bat'],
	['dpr', 'pascal'],
	['golang', 'go'],
	['html.handlebars', 'handlebars'],
	['html.hbs', 'handlebars'],
	['htmlbars', 'handlebars'],
	['ipython', 'python'],
	['irb', 'ruby'],
	['jinja', 'twig'],
	['jldoctest', 'julia'],
	['json5', 'jsonc'],
	['jsp', 'java'],
	['julia-repl', 'julia'],
	['make', 'makefile'],
	['mipsasm', 'mips'],
	['mkdown', 'markdown'],
	['obj-c', 'objective-c'],
	['obj-c++', 'objective-cpp'],
	['objc', 'objective-c'],
	['objectivec', 'objective-c'],
	['php-template', 'php'],
	['plist', 'xml'],
	['py3', 'python'],
	['shell', 'shellscript'],
	['thor', 'ruby'],
	['tk', 'tcl'],
	['toml', 'ini'],
	['vbnet', 'vb'],
	['vbscript', 'vb'],
	['wsf', 'xml'],
	['xjb', 'xml'],
]);

/**
 * The language that `name` after a code block's fence stands for, ignoring case, or null for none: a
 * name of highlight.js, else a language's identity, one of its names, or an ending of its file names.
 */
export function codeLanguageId(
	declared: readonly languages.ILanguageExtensionPoint[],
	name: string,
): string | null {
	const lowered = name.toLowerCase();
	const known = CODE_LANGUAGE_IDS.get(lowered);
	if (known !== undefined) return known;
	const found =
		declared.find(({ id }) => id === lowered) ??
		declared.find(({ aliases }) => aliases?.some((alias) => alias.toLowerCase() === lowered)) ??
		declared.find(({ extensions }) => extensions?.includes(`.${lowered}`));
	return found?.id ?? null;
}
