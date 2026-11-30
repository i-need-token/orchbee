import type { CodeEditorTextHandle } from './code-editor-text-handle';

/** What acting on the changes the selections touch makes of a text. */
export type CodeEditorRangeEdit =
	| { readonly kind: 'text'; readonly text: string }
	/** There is no text to act on, or no diff of it. */
	| { readonly kind: 'unavailable' }
	/** The selections touch no change. */
	| { readonly kind: 'untouched' };

/**
 * The changes between an editor's text and the text it is compared with, as VS Code's Git acts on
 * those the editor's selections touch. Each waits for the diff of the text as it stands.
 */
export interface CodeEditorRangeEdits {
	/**
	 * Revert Selected Ranges: undoes the touched changes in the editor as one step of its undo stack,
	 * leaving the selections and the lines in sight where they were.
	 */
	revert(): Promise<'reverted' | 'unavailable' | 'untouched'>;
	/** Stage Selected Ranges: the compared text with the touched changes. */
	stage(): Promise<CodeEditorRangeEdit>;
	/** Unstage Selected Ranges: the editor's text without the touched changes. */
	unstage(): Promise<CodeEditorRangeEdit>;
}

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
