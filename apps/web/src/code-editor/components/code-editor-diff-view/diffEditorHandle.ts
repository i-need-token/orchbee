import type { CodeEditorDiffHandle } from '../../code-editor-diff-handle';
import type { CodeEditorLineChanges } from '../../code-editor-line-changes';
import type { CodeEditorTextHandle } from '../../code-editor-text-handle';
import { lineChangeRanges, type LineChangeDiff } from '../../lineChangeRanges';
import type { editor } from '../../monaco-entry';
import { textEditorHandle, type TextEditorHandleRuntime } from '../../textEditorHandle';

interface DiffEditorHandleOptions {
	/** The right side's changes against its file's versions. */
	readonly lineChanges: CodeEditorLineChanges;
	/** The diff the editor shows, once it is computed for the sides' texts as they stand. */
	readonly settled: () => Promise<LineChangeDiff | null>;
}

/** A diff editor as its view's owner may use it, with what ends its watch of which side is current. */
export function diffEditorHandle(
	instance: editor.IStandaloneDiffEditor,
	runtime: TextEditorHandleRuntime,
	{ lineChanges, settled }: DiffEditorHandleOptions,
): { readonly dispose: () => void; readonly handle: CodeEditorDiffHandle } {
	const modifiedEditor = instance.getModifiedEditor();
	const originalEditor = instance.getOriginalEditor();
	const modified = { ...textEditorHandle(modifiedEditor, runtime), lineChanges };
	const original = textEditorHandle(originalEditor, runtime);
	let current: CodeEditorTextHandle = modified;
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
			lineChanges,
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
