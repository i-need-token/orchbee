import type { CodeEditorDiffHandle } from '../../code-editor-diff-handle';
import { lineChangeRanges, type LineChangeDiff } from '../../lineChangeRanges';
import type { editor } from '../../monaco-entry';
import { textEditorHandle, type TextEditorHandleRuntime } from '../../textEditorHandle';

/**
 * A diff editor as its view's owner may use it, with what ends its watch of which side is current.
 * `settled` answers the diff it shows once it is computed for the sides' texts as they stand.
 */
export function diffEditorHandle(
	instance: editor.IStandaloneDiffEditor,
	runtime: TextEditorHandleRuntime,
	settled: () => Promise<LineChangeDiff | null>,
): { readonly dispose: () => void; readonly handle: CodeEditorDiffHandle } {
	const modifiedEditor = instance.getModifiedEditor();
	const originalEditor = instance.getOriginalEditor();
	const modified = textEditorHandle(modifiedEditor, runtime);
	const original = textEditorHandle(originalEditor, runtime);
	let current = modified;
	const watches = [
		originalEditor.onDidFocusEditorWidget(() => {
			current = original;
		}),
		modifiedEditor.onDidFocusEditorWidget(() => {
			current = modified;
		}),
		instance.onDidChangeModel(() => {
			current = modified;
		}),
	];
	return {
		dispose: () => {
			for (const watch of watches) watch.dispose();
		},
		handle: {
			changeIndentation: modified.changeIndentation,
			changeLanguageMode: modified.changeLanguageMode,
			changeLineEnding: modified.changeLineEnding,
			contains: (node) => instance.getContainerDomNode().contains(node),
			focus: () => current.focus(),
			goToLine: modified.goToLine,
			hasTextFocus: () => modified.hasTextFocus() || original.hasTextFocus(),
			mergeConflicts: null,
			modified,
			modifiedIsCurrent: () => current === modified,
			quickDiff: null,
			ranges: lineChangeRanges({ instance: modifiedEditor, settled }),
			run: (id) => current.run(id),
			searchResults: null,
			searchSeed: () => (original.hasTextFocus() ? original : modified).searchSeed(),
			showInCorner: modified.showInCorner,
			status: modified.status,
			subscribeStatus: modified.subscribeStatus,
			supportedActions: () => current.supportedActions(),
			supports: (id) => current.supports(id),
			writable: () => current.writable(),
		},
	};
}
