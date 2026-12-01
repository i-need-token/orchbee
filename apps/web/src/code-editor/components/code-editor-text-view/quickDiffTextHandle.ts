import type { CodeEditorTextHandle } from '../../code-editor-text-handle';
import type { QuickDiffController } from './QuickDiffController';

/**
 * A text editor with Quick Diff as its view's owner may use it: while a peek shows, the editor's
 * commands act on the one of the editor and the peek's sides that has the keys, or had them last.
 */
export function quickDiffTextHandle(
	outer: CodeEditorTextHandle,
	quickDiff: QuickDiffController,
): CodeEditorTextHandle {
	const current = (): CodeEditorTextHandle => quickDiff.currentHandle() ?? outer;
	return {
		...outer,
		focus: () => current().focus(),
		hasTextFocus: () => outer.hasTextFocus() || quickDiff.hasTextFocus(),
		lineChanges: quickDiff,
		quickDiff,
		run: (id) => current().run(id),
		searchSeed: () => current().searchSeed(),
		supportedActions: () => current().supportedActions(),
		supports: (id) => current().supports(id),
		toggleWordWrap: () => current().toggleWordWrap(),
		writable: () => current().writable(),
	};
}
