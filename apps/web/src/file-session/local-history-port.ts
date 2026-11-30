import type { FileResult } from './file-error';

/** One version of a file that Local History keeps. */
export interface LocalHistoryEntry {
	readonly id: string;
	/** The name a person gave it; null while its source names it. */
	readonly label: string | null;
	readonly size: number;
	/** How it came to be: a save, a restore, a move to another folder, or a rename in its folder. */
	readonly source: 'move' | 'rename' | 'restore' | 'save';
	/** When the file had this content, in milliseconds. */
	readonly timestamp: number;
}

/** Each mutation names a fresh ID of 32 lowercase hex digits, under which the backend keeps it. */
interface LocalHistoryMutation {
	readonly path: string;
	readonly requestId: string;
}

/**
 * The versions of a Workspace's files that Local History keeps on their machine, as the overlay
 * saves, restores, moves and renames them. A version's content is read as the file's, with the
 * entry named.
 */
export interface LocalHistoryPort {
	/** Deletes entries of one file, at most 50; one already gone is skipped. */
	delete(
		request: LocalHistoryMutation & { readonly entries: readonly string[] },
		signal: AbortSignal,
	): Promise<FileResult<null>>;
	/** Every file in the Workspace's scope that has entries. */
	files(signal: AbortSignal): Promise<FileResult<readonly string[]>>;
	/** A file's entries, oldest first. */
	list(path: string, signal: AbortSignal): Promise<FileResult<readonly LocalHistoryEntry[]>>;
	/** Where the copy that keeps an entry's content stands, on the machine that holds the file. */
	locate(
		request: { readonly entry: string; readonly path: string },
		signal: AbortSignal,
	): Promise<FileResult<string>>;
	/** Names an entry, which then no later save replaces. */
	rename(
		request: LocalHistoryMutation & { readonly entry: string; readonly label: string },
		signal: AbortSignal,
	): Promise<FileResult<null>>;
	/** Writes an entry's content over its file, and records that as a new entry. */
	restore(
		request: LocalHistoryMutation & { readonly entry: string },
		signal: AbortSignal,
	): Promise<FileResult<null>>;
	/**
	 * Tells which file's entries this session may have changed; null when a move or a rename took
	 * entries along, which may be those of any file.
	 */
	subscribe(listener: (path: string | null) => void): () => void;
}
