import type { CodeEditorIndentation } from './code-editor-text-handle';
import type { editor } from './monaco-entry';

/** Monaco's default, which VS Code's `editor.tabSize` has as well. */
const CONFIGURED_TAB_SIZE = 4;

/** VS Code's indentation sizes for the model `instance` shows now, or null while it shows none. */
export function changeIndentation(
	instance: Pick<editor.ICodeEditor, 'getModel'>,
): CodeEditorIndentation | null {
	const model = instance.getModel();
	if (model === null) return null;
	const update = (options: editor.ITextModelUpdateOptions): void => {
		if (!model.isDisposed()) model.updateOptions(options);
	};
	return {
		configuredTabSize: CONFIGURED_TAB_SIZE,
		displayTabs: (size) => update({ tabSize: size }),
		indentUsing: (kind, size) =>
			update({ indentSize: size, insertSpaces: kind === 'spaces', tabSize: size }),
		tabSize: model.getOptions().tabSize,
	};
}
