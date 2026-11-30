import type { FileError, FileResult } from './file-error';
import type { FileTransferConflict } from './file-mutation-port';

/** One file or folder of an import; a folder comes before what it holds. */
export interface FileImportItem {
	/** What it does where an item of its name already stands. */
	readonly conflict: FileTransferConflict;
	/** A file's content, read as it is sent; null for a folder. */
	readonly content: Blob | null;
	/** Its path below the target folder, its names joined by `/`. */
	readonly path: string;
}

/** How one item of an import ended. */
export type FileImportOutcome =
	| { readonly error: FileError; readonly item: FileImportItem; readonly kind: 'failed' }
	/** It stands at `path` below the target folder, its names joined by `/`. */
	| { readonly item: FileImportItem; readonly kind: 'imported'; readonly path: string }
	/** The Client could not read its content, as when the file changed or went meanwhile. */
	| { readonly item: FileImportItem; readonly kind: 'unreadable' };

interface FileImportRequest {
	/** The items, each taken once there is room for it. */
	readonly items: AsyncIterable<FileImportItem>;
	/** Hears how an item ended, once for each the import took. */
	readonly settled: (outcome: FileImportOutcome) => void;
	readonly targetDirectory: string;
}

/**
 * Brings the Client's own files into a Workspace, as VS Code's Explorer imports what the system's
 * file manager drops or pastes, so no path outside the Workspace's boundary is ever granted. A
 * session without the `files-edit` capability refuses it.
 */
export interface FileTransferPort {
	/**
	 * Brings items into a folder, each file published once its content arrived whole. An item that
	 * fails leaves the others to go on, and an item in a folder that failed fails as it did. The
	 * import's own failure, or `signal`, ends it at once: what arrived stays, and no item settles
	 * after it.
	 */
	import(request: FileImportRequest, signal: AbortSignal): Promise<FileResult<null>>;
}
