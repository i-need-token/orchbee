import type { ActionAvailability, ActionExecutionContext, ActionResult } from '@orchbee/actions';
import type { MessageDescriptor } from '@orchbee/i18n';
import type { DroppedPathPlatform } from '@orchbee/terminal/dropped-paths';

import type { FileSessionHold, FileUndoStack } from '../../../file-session';

/** A question VS Code's Search asks in a modal dialog, with Cancel and its answers. */
interface SearchViewQuestion {
	/** The answers besides Cancel, the primary one first, which takes the keys. */
	readonly answers: readonly string[];
	readonly cancel: string;
	/** What follows from the answer, below the message; empty for nothing. */
	readonly detail: string;
	readonly message: string;
}

/** Where the Search view asks its questions: the window's modal dialog, one question at a time. */
export interface SearchViewQuestions {
	/** The index of the answer chosen, or null for Cancel and for a question that could not show. */
	readonly ask: (question: SearchViewQuestion, signal: AbortSignal) => Promise<number | null>;
}

/** Opens search editors from the Search view. */
export interface SearchViewEditors {
	/** Opens a new one, which searches the files the view's boxes name. */
	readonly openNew: () => void;
	/** Opens one that runs the view's last search again. */
	readonly openResults: () => void;
}

/** What the Search view gives a Workspace's replace previews while it shows its results. */
export interface SearchViewReplacePreviewSource {
	/** The keys of the files whose matches the view shows. */
	files(): ReadonlySet<string>;
	/**
	 * Changes as each search starts, whose results replace those every preview was opened from, as a
	 * new search in VS Code disposes the file matches its previews close with.
	 */
	generation(): number;
	/** The file's text with the replacements the view would make in it now; null for none. */
	replaced(key: string, text: string): string | null;
	/** Calls `listener` after any change; the returned function stops following. */
	subscribe(listener: () => void): () => void;
}

/** Where the Search view's replacements reach the replace previews of one Workspace's files. */
export interface SearchViewReplacePreviews {
	/**
	 * Gives the previews `source` until the returned call takes it back. A preview closes once its
	 * file leaves `source`'s files, a new search starts or the source goes, as VS Code's closes with
	 * its file match.
	 */
	provide(source: SearchViewReplacePreviewSource): () => void;
}

/** Where a Workspace's replaces keep their change for Undo, and its replace previews follow them. */
export interface SearchViewFileOperations {
	/**
	 * Holds the session of a Workspace's files, or with `terminal` of that terminal's, while an undo
	 * runs; null once the Workspace is gone.
	 */
	hold(workspaceId: string, terminal: string | null): FileSessionHold | null;
	/** Where the view's replacements reach the replace previews of a Workspace's files. */
	previews(workspaceId: string): SearchViewReplacePreviews;
	/** A Workspace's undo stack for its files, which the Explorer's changes share. */
	undo(workspaceId: string): FileUndoStack;
}

/** Paths of found files, typed into a terminal for the shell of the machine that holds them. */
export interface SearchViewTerminalPaths {
	readonly paths: readonly string[];
	readonly platform: DroppedPathPlatform;
}

/** The current terminal, which Orchbee's Insert Path into Terminal types into. */
export interface SearchViewTerminals {
	/** Types the paths as a drop on the terminal does, which gives it the keys. */
	readonly insertPaths: (
		context: ActionExecutionContext,
		paths: SearchViewTerminalPaths,
	) => Promise<ActionResult<void>>;
	/** Whether it takes the paths now; hidden while there is no current terminal. */
	readonly insertPathsAvailability: (paths: SearchViewTerminalPaths) => ActionAvailability;
	/** What the menu calls it, by whether a conversation shows in the current terminal's place. */
	readonly insertPathsTitle: () => MessageDescriptor;
}

/** Where the Search view reports what VS Code would notify. */
export interface SearchViewNotifications {
	notify(request: {
		readonly message: string;
		readonly severity: 'error' | 'info' | 'warning';
	}): Promise<unknown>;
}
