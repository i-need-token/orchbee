import type { languages } from 'monaco-editor/editor/editor.api';

import { embeddedGrammar } from './embeddedGrammar';
import { GIT_COMMIT_GRAMMAR } from './git-commit-grammar';
import { IGNORE_GRAMMAR } from './ignore-grammar';
import { JSON_GRAMMAR } from './json-grammar';
import {
	GIT_COMMIT_LANGUAGE_ID,
	GIT_REBASE_LANGUAGE_ID,
	SHELL_SESSION_LANGUAGE_ID,
} from './language-ids';
import { LOG_GRAMMAR } from './log-grammar';
import { SHELL_SESSION_GRAMMAR } from './shell-session-grammar';

type Grammar = languages.IMonarchLanguage;

async function promptGrammar(): Promise<Grammar> {
	return (await import('./prompt-grammar')).PROMPT_GRAMMAR;
}

async function propertiesGrammar(): Promise<Grammar> {
	return (await import('./properties-grammar')).PROPERTIES_GRAMMAR;
}

/**
 * The grammars of VS Code's languages that Monaco has none for, by language. A small one comes with
 * the editor and any other with the first text that needs it.
 */
export const LANGUAGE_GRAMMARS: Readonly<Record<string, () => Grammar | Promise<Grammar>>> = {
	bibtex: async () => (await import('./bibtex-grammar')).BIBTEX_GRAMMAR,
	chatagent: promptGrammar,
	'cuda-cpp': async () => (await import('./cuda-cpp-grammar')).CUDA_CPP_GRAMMAR,
	diff: async () => (await import('./diff-grammar')).DIFF_GRAMMAR,
	dockercompose: () => embeddedGrammar('yaml'),
	dotenv: async () => (await import('./dotenv-grammar')).DOTENV_GRAMMAR,
	[GIT_COMMIT_LANGUAGE_ID]: () => GIT_COMMIT_GRAMMAR,
	[GIT_REBASE_LANGUAGE_ID]: async () => (await import('./git-rebase-grammar')).GIT_REBASE_GRAMMAR,
	groovy: async () => (await import('./groovy-grammar')).GROOVY_GRAMMAR,
	hlsl: async () => (await import('./hlsl-grammar')).HLSL_GRAMMAR,
	ignore: () => IGNORE_GRAMMAR,
	ini: propertiesGrammar,
	instructions: promptGrammar,
	jade: async () => (await import('./pug-grammar')).PUG_GRAMMAR,
	javascriptreact: () => embeddedGrammar('javascript'),
	json: () => JSON_GRAMMAR,
	jsonc: () => JSON_GRAMMAR,
	jsonl: () => JSON_GRAMMAR,
	latex: async () => (await import('./tex-grammar')).LATEX_GRAMMAR,
	log: () => LOG_GRAMMAR,
	makefile: async () => (await import('./makefile-grammar')).MAKEFILE_GRAMMAR,
	'objective-cpp': async () => (await import('./objective-cpp-grammar')).OBJECTIVE_CPP_GRAMMAR,
	prompt: promptGrammar,
	properties: propertiesGrammar,
	raku: async () => (await import('./raku-grammar')).RAKU_GRAMMAR,
	shaderlab: async () => (await import('./shaderlab-grammar')).SHADERLAB_GRAMMAR,
	[SHELL_SESSION_LANGUAGE_ID]: () => SHELL_SESSION_GRAMMAR,
	shellscript: async () => (await import('./shell-grammar')).SHELL_GRAMMAR,
	skill: promptGrammar,
	snippets: () => JSON_GRAMMAR,
	tex: async () => (await import('./tex-grammar')).TEX_GRAMMAR,
	typescriptreact: () => embeddedGrammar('typescript'),
	xsl: () => embeddedGrammar('xml'),
};
