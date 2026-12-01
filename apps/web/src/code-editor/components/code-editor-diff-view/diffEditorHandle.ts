import type { CodeEditorDiffHandle } from '../../code-editor-diff-handle';
import type { CodeEditorDiffLayout } from '../../code-editor-diff-options';
import type { CodeEditorLineChanges } from '../../code-editor-line-changes';
import { diffTextHandles } from '../../diffTextHandles';
import type { DiffDifferences } from '../../followDiffDifferences';
import { lineChangeRanges, type LineChangeDiff } from '../../lineChangeRanges';
import type { editor } from '../../monaco-entry';
import type { TextEditorHandleRuntime } from '../../textEditorHandle';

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
	const { dispose, modified, modifiedIsCurrent, whole } = diffTextHandles({
		instance,
		lineChanges,
		runtime,
	});
	return {
		dispose,
		handle: {
			...whole,
			differences: differences.read,
			goToChange: (direction) => instance.goToDiff(direction),
			goToDifference: (direction) => {
				if (direction === 'next') instance.accessibleDiffViewerNext();
				else instance.accessibleDiffViewerPrev();
			},
			layout,
			modified,
			modifiedIsCurrent,
			ranges: lineChangeRanges({ instance: instance.getModifiedEditor(), settled }),
			// Monaco tells it only by what stands in the viewer, which empties as it closes.
			showsAccessibleViewer: () =>
				instance.getContainerDomNode().querySelector('.diff-review-content') !== null,
			subscribeDifferences: differences.subscribe,
		},
	};
}
