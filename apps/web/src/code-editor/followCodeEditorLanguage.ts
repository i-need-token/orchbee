import { codeEditorCompactness } from './code-editor-compactness';
import { codeEditorLanguageOptions } from './codeEditorLanguageOptions';
import type { editor } from './monaco-entry';

/**
 * Makes an editor that shows `model`, or a diff with it on the right, follow its language's defaults
 * from now on, but for line numbers while it is compact; `update` gives the editor its options.
 */
export function followCodeEditorLanguage(
	model: editor.ITextModel,
	update: (options: editor.IEditorOptions) => void,
): { dispose(): void } {
	const show = (): void => {
		const options = codeEditorLanguageOptions(model.getLanguageId());
		update(codeEditorCompactness.isCompact() ? { ...options, lineNumbers: 'off' } : options);
	};
	show();
	return model.onDidChangeLanguage(show);
}
