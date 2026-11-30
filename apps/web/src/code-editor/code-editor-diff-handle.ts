import type { CodeEditorRangeEdits } from './code-editor-range-edits';
import type { CodeEditorTextHandle } from './code-editor-text-handle';

/**
 * What a diff view's owner may do with its editor. The editor's commands act on its current side:
 * the one with the keys, or the one that had them last, at first the right. What VS Code's status
 * bar shows and changes belongs to the right side, as in VS Code's diff editor.
 */
export interface CodeEditorDiffHandle extends CodeEditorTextHandle {
	/** The right side, which takes the keys as VS Code opens a diff. */
	readonly modified: CodeEditorTextHandle;
	/** Whether the right side is the current one. */
	modifiedIsCurrent(): boolean;
	/** The changes the right side's selections touch. */
	readonly ranges: CodeEditorRangeEdits;
}
