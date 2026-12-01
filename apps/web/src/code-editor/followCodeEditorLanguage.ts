import { codeEditorLanguageOptions } from './codeEditorLanguageOptions';
import type { editor } from './monaco-entry';

/**
 * Makes an editor that shows `model`, or a diff with it on the right, follow its language's defaults
 * from now on; `update` gives the editor its options.
 */
export function followCodeEditorLanguage(
	model: editor.ITextModel,
	update: (options: editor.IEditorOptions) => void,
): { dispose(): void } {
	const show = (): void => update(codeEditorLanguageOptions(model.getLanguageId()));
	show();
	return model.onDidChangeLanguage(show);
}
