import type { languages } from './monaco-entry';

const MAKEFILE_LANGUAGE_ID = 'makefile';

/** VS Code's language configuration: brackets, `#` comments and the pairs it closes. */
const MAKEFILE_CONFIGURATION: languages.LanguageConfiguration = {
	autoClosingPairs: [
		{ close: '}', open: '{' },
		{ close: ']', open: '[' },
		{ close: ')', open: '(' },
		{ close: "'", notIn: ['string', 'comment'], open: "'" },
		{ close: '"', notIn: ['string', 'comment'], open: '"' },
	],
	brackets: [
		['{', '}'],
		['[', ']'],
		['(', ')'],
	],
	// A comment that starts a recipe's line after its tab is the shell's.
	comments: { lineComment: { comment: '#', noIndent: true } },
};

/**
 * Declares VS Code's language for makefiles, which Monaco lists none of, though it keeps the tabs that
 * a recipe's lines start with; its text has one color.
 */
export function registerMakefileLanguage(
	target: Pick<typeof languages, 'register' | 'setLanguageConfiguration'>,
): void {
	target.register({
		aliases: ['Makefile', MAKEFILE_LANGUAGE_ID],
		extensions: ['.mak', '.mk'],
		filenames: ['Makefile', 'makefile', 'GNUmakefile', 'OCamlMakefile'],
		firstLine: String.raw`^#!\s*/usr/bin/make`,
		id: MAKEFILE_LANGUAGE_ID,
	});
	target.setLanguageConfiguration(MAKEFILE_LANGUAGE_ID, MAKEFILE_CONFIGURATION);
}
