import { codeEditorCompactness } from './code-editor-compactness';
import { codeEditorLanguageOptions } from './codeEditorLanguageOptions';
import type { editor } from './monaco-entry';

/**
 * Makes an editor that shows `model`, or a diff with it on the right, follow its language's defaults
 * from now on, but for line numbers while it is compact; `update` gives the editor its options, and
 * `node` is the editor's element.
 */
export function followCodeEditorLanguage(
	model: editor.ITextModel,
	update: (options: editor.IEditorOptions) => void,
	node: HTMLElement,
): { dispose(): void } {
	const show = (): void => {
		const options = codeEditorLanguageOptions(model.getLanguageId());
		const compact = codeEditorCompactness.isCompact(node);
		update(compact ? { ...options, lineNumbers: 'off' } : options);
	};
	show();
	return model.onDidChangeLanguage(show);
}
