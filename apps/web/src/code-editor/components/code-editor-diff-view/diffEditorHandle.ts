import type { CodeEditorDiffHandle } from '../../code-editor-diff-handle';
import type { CodeEditorDiffLayout } from '../../code-editor-diff-options';
import type { CodeEditorLineChanges } from '../../code-editor-line-changes';
import type { CodeEditorTextHandle } from '../../code-editor-text-handle';
import type { DiffDifferences } from '../../followDiffDifferences';
import { lineChangeRanges, type LineChangeDiff } from '../../lineChangeRanges';
import type { editor } from '../../monaco-entry';
import { textEditorHandle, type TextEditorHandleRuntime } from '../../textEditorHandle';
import { followDiffWordWrap } from '../../word-wrap';

interface DiffEditorHandleOptions {
	readonly differences: DiffDifferences;
	readonly instance: editor.IStandaloneDiffEditor;
	readonly layout: CodeEditorDiffLayout;
	/** The right side's changes against its file's versions. */
	readonly lineChanges: CodeEditorLineChanges;
	readonly runtime: TextEditorHandleRuntime;
	/** The diff the editor shows, once it is computed for the sides' texts as they stand. */
	readonly settled: () => Promise<LineChangeDiff | null>;
}

/**
 * A diff editor as its view's owner may use it, with what ends its watch of which side is current.
 */
export function diffEditorHandle({
	differences,
	instance,
	layout,
	lineChanges,
	runtime,
	settled,
}: DiffEditorHandleOptions): {
	readonly dispose: () => void;
	readonly handle: CodeEditorDiffHandle;
} {
	const modifiedEditor = instance.getModifiedEditor();
	const originalEditor = instance.getOriginalEditor();
	const modified = { ...textEditorHandle(modifiedEditor, runtime), lineChanges };
	const original = textEditorHandle(originalEditor, runtime);
	const wordWrap = followDiffWordWrap(instance);
	let current: CodeEditorTextHandle = modified;
	const watches = [
		wordWrap,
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
			differences: differences.read,
			focus: () => current.focus(),
			goToChange: (direction) => instance.goToDiff(direction),
			goToDifference: (direction) => {
				if (direction === 'next') instance.accessibleDiffViewerNext();
				else instance.accessibleDiffViewerPrev();
			},
			goToLine: modified.goToLine,
			hasTextFocus: () => modified.hasTextFocus() || original.hasTextFocus(),
			layout,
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
			showInEmptyText: modified.showInEmptyText,
			selection: modified.selection,
			// Monaco tells it only by what stands in the viewer, which empties as it closes.
			showsAccessibleViewer: () =>
				instance.getContainerDomNode().querySelector('.diff-review-content') !== null,
			status: modified.status,
			subscribeDifferences: differences.subscribe,
			subscribeSelection: modified.subscribeSelection,
			subscribeStatus: modified.subscribeStatus,
			supportedActions: () => current.supportedActions(),
			supports: (id) => current.supports(id),
			toggleWordWrap: () => wordWrap.toggle(current === modified ? modifiedEditor : originalEditor),
			writable: () => current.writable(),
		},
	};
}
