import type { editor, languages } from 'monaco-editor/editor/editor.api';

import { BUILT_IN_LANGUAGES } from './built-in-languages';
import { LANGUAGE_CONFIGURATIONS } from './language-configurations';
import { LANGUAGE_GRAMMARS } from './language-grammars';
import { SEARCH_RESULT_LANGUAGE_ID, SHELL_SESSION_LANGUAGE_ID } from './language-ids';
import { searchResultGrammar } from './searchResultGrammar';

/** What declaring languages needs of Monaco. */
interface CodeEditorLanguagesRuntime {
	readonly editor: Pick<typeof editor, 'colorize'>;
	readonly languages: Pick<
		typeof languages,
		| 'getLanguages'
		| 'onLanguageEncountered'
		| 'register'
		| 'registerTokensProviderFactory'
		| 'setLanguageConfiguration'
	>;
}

/**
 * Declares VS Code's languages to Monaco over the ones its modules declare. Nothing here needs Monaco's
 * services, with which it would read every declaration again after each one.
 */
export function registerCodeEditorLanguages(runtime: CodeEditorLanguagesRuntime): void {
	const declared = runtime.languages.getLanguages();
	for (const language of BUILT_IN_LANGUAGES) runtime.languages.register(language);
	runtime.languages.register({ aliases: [], id: SHELL_SESSION_LANGUAGE_ID });
	for (const [id, create] of Object.entries(LANGUAGE_GRAMMARS)) {
		runtime.languages.registerTokensProviderFactory(id, { create });
	}
	runtime.languages.registerTokensProviderFactory(SEARCH_RESULT_LANGUAGE_ID, {
		create: () => searchResultGrammar(declared),
	});
	for (const [id, configuration] of Object.entries(LANGUAGE_CONFIGURATIONS)) {
		runtime.languages.onLanguageEncountered(id, () => {
			void configureLanguage(runtime, id, configuration);
		});
	}
}

/**
 * Sets a language's configuration, of which each part replaces the same part of the ones set before.
 * Monaco sets its own once the module with the language's grammar has loaded, so this waits for that.
 */
async function configureLanguage(
	runtime: CodeEditorLanguagesRuntime,
	id: string,
	configuration: languages.LanguageConfiguration,
): Promise<void> {
	await Promise.allSettled([runtime.editor.colorize('', id, {})]);
	runtime.languages.setLanguageConfiguration(id, configuration);
}
