import type { CodeEditorTokenization } from './code-editor-tokenization';
import type { editor, languages } from './monaco-entry';

/**
 * Tells `tokenization` as the tokenizer of each language starts to serve: Monaco loads it once a
 * model has the language or a tokenizer meets it embedded, and tokenizes those models again then.
 */
export function followCodeEditorTokenizers(
	tokenization: CodeEditorTokenization,
	runtime: {
		readonly editor: Pick<typeof editor, 'colorize'>;
		readonly languages: Pick<typeof languages, 'getLanguages' | 'onLanguageEncountered'>;
	},
): void {
	const restart = (): void => tokenization.restart();
	for (const id of new Set(runtime.languages.getLanguages().map((language) => language.id))) {
		runtime.languages.onLanguageEncountered(id, () => {
			// Colorizing waits for the language's tokenizer, and for those it embeds from its start.
			void runtime.editor.colorize('', id, {}).then(restart, restart);
		});
	}
}
