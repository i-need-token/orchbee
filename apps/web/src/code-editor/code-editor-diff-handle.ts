import type { CodeEditorDiffLayout } from './code-editor-diff-options';
import type { CodeEditorRangeEdits } from './code-editor-range-edits';
import type { CodeEditorTextHandle } from './code-editor-text-handle';

/** What a diff's sides differ in: their lines, only the space a diff may leave out, or nothing. */
export type CodeEditorDifferences = 'changes' | 'none' | 'whitespace';

/**
 * What a diff view's owner may do with its editor. The editor's commands act on its current side:
 * the one with the keys, or the one that had them last, at first the right. What VS Code's status
 * bar shows and changes belongs to the right side, as in VS Code's diff editor.
 */
export interface CodeEditorDiffHandle extends CodeEditorTextHandle {
	/** What the sides differ in; null until the diff is computed, and while it shows none. */
	differences(): CodeEditorDifferences | null;
	/** Moves the right side to its next or previous change, around the ends. */
	goToChange(direction: 'next' | 'previous'): void;
	/**
	 * VS Code's Go to Next and Previous Difference: opens the accessible diff viewer over the sides, or
	 * moves in it.
	 */
	goToDifference(direction: 'next' | 'previous'): void;
	/** How the diff shows its sides while its width chooses. */
	readonly layout: CodeEditorDiffLayout;
	/** The right side, which takes the keys as VS Code opens a diff. */
	readonly modified: CodeEditorTextHandle;
	/** Whether the right side is the current one. */
	modifiedIsCurrent(): boolean;
	/** The changes the right side's selections touch. */
	readonly ranges: CodeEditorRangeEdits;
	/** Whether the accessible diff viewer shows over the sides. */
	showsAccessibleViewer(): boolean;
	/** Calls `listener` whenever `differences` answers differently, until the function returned runs. */
	subscribeDifferences(listener: () => void): () => void;
}
