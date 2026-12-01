import type { languages } from 'monaco-editor/editor/editor.api';

import { embeddedGrammar } from './embeddedGrammar';
import { GIT_COMMIT_GRAMMAR } from './git-commit-grammar';
import { JSON_GRAMMAR } from './json-grammar';
import { GIT_COMMIT_LANGUAGE_ID, SHELL_SESSION_LANGUAGE_ID } from './language-ids';
import { LOG_GRAMMAR } from './log-grammar';
import { SHELL_SESSION_GRAMMAR } from './shell-session-grammar';

type Grammar = languages.IMonarchLanguage;

/**
 * The grammars of VS Code's languages that Monaco has none for, by language. A small one comes with
 * the editor and any other with the first text that needs it.
 */
export const LANGUAGE_GRAMMARS: Readonly<Record<string, () => Grammar | Promise<Grammar>>> = {
	dockercompose: () => embeddedGrammar('yaml'),
	[GIT_COMMIT_LANGUAGE_ID]: () => GIT_COMMIT_GRAMMAR,
	jade: async () => (await import('./pug-grammar')).PUG_GRAMMAR,
	javascriptreact: () => embeddedGrammar('javascript'),
	json: () => JSON_GRAMMAR,
	jsonc: () => JSON_GRAMMAR,
	jsonl: () => JSON_GRAMMAR,
	log: () => LOG_GRAMMAR,
	[SHELL_SESSION_LANGUAGE_ID]: () => SHELL_SESSION_GRAMMAR,
	shellscript: async () => (await import('./shell-grammar')).SHELL_GRAMMAR,
	snippets: () => JSON_GRAMMAR,
	typescriptreact: () => embeddedGrammar('typescript'),
	xsl: () => embeddedGrammar('xml'),
};
