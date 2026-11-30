import type { FileError } from './file-error';

/**
 * One undoable change to a Workspace's files, as VS Code's undo service keeps a workspace element.
 * The view that made it names itself as its source: its own Undo takes its newest element, and an
 * element asks first only where `confirmBeforeUndo` says so. A change that spans several files, as
 * Replace All's, is one element whose steps check each file before they touch it.
 */
export interface FileUndoElement {
	/** Asks before undoing even from its own source, as VS Code's `confirmBeforeUndo`. */
	readonly confirmBeforeUndo: boolean;
	/** What the undo question and a failure's notice call it, such as “Create a.txt”. */
	readonly label: string;
	/**
	 * The comparison keys of the files and folders it touched. A failed undo or redo drops every
	 * element that shares one, as VS Code drops the stacks of the resources a failed element touched.
	 */
	readonly resources: readonly string[];
	/** The view that made it, such as `explorer`, whose own Undo and Redo take it. */
	readonly source: string;
	/** Makes the change again once it was undone; null once done, else why it could not. */
	redo(signal: AbortSignal): Promise<FileError | null>;
	/** Takes the change back; null once done, else why it could not. */
	undo(signal: AbortSignal): Promise<FileError | null>;
}

/** What an undo or a redo came to. */
export type FileUndoOutcome =
	/** The source had nothing to take back or make again, or another undo or redo was running. */
	| { readonly kind: 'none' }
	/** The person answered No to the question before it. */
	| { readonly kind: 'declined' }
	| { readonly kind: 'done'; readonly label: string }
	/** The element and every one sharing a resource with it are gone from the stack. */
	| { readonly error: FileError; readonly kind: 'failed'; readonly label: string };

/**
 * How far an editor's Undo took back an element it claimed: all of it, which then waits to be made
 * again; part of it, which keeps the rest; nothing, as the person answered Cancel; or why it could
 * not.
 */
export type FileUndoStep = 'declined' | 'part' | 'whole' | FileError;

/**
 * A Workspace's undo stack for changes to its files, which the File Bar's views share. Pushing an
 * element drops what was undone before it among the resources it touches, as VS Code's per-resource
 * stacks do; one undo or redo runs at a time.
 */
export interface FileUndoStack {
	canRedo(source: string): boolean;
	canUndo(source: string): boolean;
	/**
	 * The newest change to undo that touched the resource, whatever its source, which a file's
	 * editor reads as the top of VS Code's stack for that file; null for none.
	 */
	newest(resource: string): FileUndoElement | null;
	push(element: FileUndoElement): void;
	/** Makes the oldest change the source undid again, as VS Code's redo for a source does. */
	redo(source: string): Promise<FileUndoOutcome>;
	/** Hears every change of what can be undone or made again; bound. */
	readonly subscribe: (listener: () => void) => () => void;
	/**
	 * Takes back the source's newest change, asking `confirm` first, with the element's label, when
	 * the element asks for it.
	 */
	undo(source: string, confirm: (label: string) => Promise<boolean>): Promise<FileUndoOutcome>;
	/**
	 * Takes back the change a file's editor claimed, wholly or in part, with `step` while no other
	 * undo or redo runs. An element left without resources is gone; a failed step drops every element
	 * that shares a resource with it, as a failed undo does.
	 */
	undoElement(
		element: FileUndoElement,
		step: (signal: AbortSignal) => Promise<FileUndoStep>,
	): Promise<FileUndoOutcome>;
}
