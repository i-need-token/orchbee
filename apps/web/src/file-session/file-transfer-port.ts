import type { FileError, FileResult } from './file-error';
import type { FileTransferConflict } from './file-mutation-port';
import type { FilePathRules } from './file-resource';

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

/** A file an export writes; its content comes in order. */
export interface FileExportFile {
	/** Ends the file, whose content is whole; null once it did, or why it could not. */
	close(): Promise<FileError | null>;
	/** Removes the file, whose content does not come whole. */
	drop(): void;
	/** Takes what follows; null once it did, or why it could not. */
	write(data: Uint8Array): Promise<FileError | null>;
}

/** Where an export puts an item, by the names below it, none for the item itself. */
export interface FileExportTarget {
	/** Opens a file to write, whose folder is made. */
	file(names: readonly string[]): Promise<FileResult<FileExportFile>>;
	/** Makes a folder, before what it holds; null once it did, or why it could not. */
	folder(names: readonly string[]): Promise<FileError | null>;
}

interface FileExportRequest {
	/** Hears of each item in a folder that the export leaves out, and why when that is known. */
	readonly leftOut: (name: string, error: FileError | null) => void;
	/** The file, or the folder with all it holds. */
	readonly path: string;
	readonly rules: FilePathRules;
	readonly target: FileExportTarget;
}

/**
 * Brings the Client's own files into a Workspace, as VS Code's Explorer imports what the system's
 * file manager drops or pastes, so no path outside the Workspace's boundary is ever granted, and
 * hands a Workspace's files to the Client. A session without the `files-edit` capability refuses
 * either.
 */
export interface FileTransferPort {
	/**
	 * Hands a file, or a folder with all it holds, to the Client's target as they are read. An item in
	 * a folder that cannot be read or written leaves the others to go on, and takes what it holds with
	 * it. The item's own failure, or `signal`, ends the export at once, and what the target took stays
	 * with it.
	 */
	export(request: FileExportRequest, signal: AbortSignal): Promise<FileResult<null>>;
	/**
	 * Brings items into a folder, each file published once its content arrived whole. An item that
	 * fails leaves the others to go on, and an item in a folder that failed fails as it did. The
	 * import's own failure, or `signal`, ends it at once: what arrived stays, and no item settles
	 * after it.
	 */
	import(request: FileImportRequest, signal: AbortSignal): Promise<FileResult<null>>;
}
