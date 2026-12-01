import type { CodeEditorLineChanges } from './code-editor-line-changes';
import type { CodeEditorTextHandle } from './code-editor-text-handle';
import type { editor } from './monaco-entry';
import { textEditorHandle, type TextEditorHandleRuntime } from './textEditorHandle';
import { followDiffWordWrap } from './word-wrap';

interface DiffTextHandlesOptions {
	readonly instance: editor.IStandaloneDiffEditor;
	/** The right side's changes against its file's versions; null for none. */
	readonly lineChanges: CodeEditorLineChanges | null;
	readonly runtime: TextEditorHandleRuntime;
}

/** A diff editor as its view's owner may use it, whichever files it compares. */
interface DiffTextHandles {
	/** Ends the watch of which side is current. */
	readonly dispose: () => void;
	/** The right side. */
	readonly modified: CodeEditorTextHandle;
	/** Whether the right side is the current one. */
	readonly modifiedIsCurrent: () => boolean;
	/**
	 * Both sides as one editor, whose commands act on the current side: the one with the keys, or the
	 * one that had them last, at first the right. What VS Code's status bar shows is the right side's.
	 */
	readonly whole: CodeEditorTextHandle;
}

export function diffTextHandles({
	instance,
	lineChanges,
	runtime,
}: DiffTextHandlesOptions): DiffTextHandles {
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
		modified,
		modifiedIsCurrent: () => current === modified,
		whole: {
			changeIndentation: modified.changeIndentation,
			changeLanguageMode: modified.changeLanguageMode,
			changeLineEnding: modified.changeLineEnding,
			contains: (node) => instance.getContainerDomNode().contains(node),
			focus: () => current.focus(),
			goToLine: modified.goToLine,
			hasTextFocus: () => modified.hasTextFocus() || original.hasTextFocus(),
			lineChanges,
			mergeConflicts: null,
			quickDiff: null,
			run: (id) => current.run(id),
			searchResults: null,
			searchSeed: () => (original.hasTextFocus() ? original : modified).searchSeed(),
			selection: modified.selection,
			showInCorner: modified.showInCorner,
			showInEmptyText: modified.showInEmptyText,
			status: modified.status,
			subscribeSelection: modified.subscribeSelection,
			subscribeStatus: modified.subscribeStatus,
			supportedActions: () => current.supportedActions(),
			supports: (id) => current.supports(id),
			toggleWordWrap: () => wordWrap.toggle(current === modified ? modifiedEditor : originalEditor),
			writable: () => current.writable(),
		},
	};
}
