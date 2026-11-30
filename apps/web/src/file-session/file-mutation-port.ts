import type { FileError, FileResult } from './file-error';
import type { FileEntry } from './file-tree-port';

/**
 * What a move or a copy does where an item of the source's name already stands in the target
 * folder: fail it, replace that item, take the next free name as VS Code's simple incremental naming
 * does, "name copy" then "name copy 2", or merge a folder into the folder there.
 */
export type FileTransferConflict = 'fail' | 'increment' | 'merge' | 'replace';

/** Each mutation names a fresh ID of 32 lowercase hex digits, under which the backend keeps it. */
interface FileMutationRequest {
	readonly requestId: string;
}

interface FileCreateRequest extends FileMutationRequest {
	/** Missing folders above it are created first. */
	readonly path: string;
	readonly type: 'directory' | 'file';
}

interface FileRenameRequest extends FileMutationRequest {
	readonly from: string;
	/**
	 * Its new path, whose missing folders are created first. A path that differs from `from` only
	 * in case renames the item on a file system that ignores case.
	 */
	readonly to: string;
}

interface FileTransferRequest extends FileMutationRequest {
	readonly conflict: FileTransferConflict;
	readonly kind: 'copy' | 'move';
	/** At most 256 items, each taken into `targetDirectory` under its own name. */
	readonly sources: readonly string[];
	readonly targetDirectory: string;
}

/** What became of one source of a move or copy. */
export interface FileTransferItem {
	/** Why it failed; a move across volumes may copy it and then fail to remove the source. */
	readonly error: FileError | null;
	/** Where it went; null when it went nowhere. */
	readonly path: string | null;
	readonly source: string;
}

interface FileDeleteRequest extends FileMutationRequest {
	/**
	 * Keeps what an undo recreates, as VS Code's bulk delete keeps it: each folder, and each file of
	 * at most 5,000,000 bytes with its content.
	 */
	readonly capture: boolean;
	/** The trash never falls back to a permanent deletion; it fails as `trash-unavailable` instead. */
	readonly mode: 'permanent' | 'trash';
	/** At most 256 items, each deleted with everything below it. */
	readonly paths: readonly string[];
}

/** What a deletion did to each item. */
export interface FileDeleted {
	readonly items: readonly { readonly error: FileError | null; readonly path: string }[];
	/** What `restore` recreates, while the backend still keeps it; null without a capture. */
	readonly stash: string | null;
}

interface FileRestoreRequest extends FileMutationRequest {
	readonly stash: string;
}

/**
 * Creating, renaming, moving, copying and deleting a Workspace's files and folders, as VS Code's
 * Explorer does through its file service. A session without the `files-edit` capability refuses
 * each, and none of them reaches the file overlay's tabs: the caller moves or closes those.
 */
export interface FileMutationPort {
	/**
	 * Makes the items a person copied or cut the connection's clipboard, which a paste may then read
	 * from any Workspace of the machine after its root moved, and move when they were cut; none clears
	 * it.
	 */
	clipboard(paths: readonly string[], cut: boolean): Promise<FileResult<null>>;
	/** Creates a file or folder; `exists` when anything stands at its path. */
	create(request: FileCreateRequest, signal: AbortSignal): Promise<FileResult<FileEntry>>;
	delete(request: FileDeleteRequest, signal: AbortSignal): Promise<FileResult<FileDeleted>>;
	/** Renames or moves one item; `exists` when another item stands at its new path. */
	rename(request: FileRenameRequest, signal: AbortSignal): Promise<FileResult<FileEntry>>;
	/**
	 * Recreates what a captured deletion removed, each item where it was; `undo-expired` once the
	 * backend let it go.
	 */
	restore(
		request: FileRestoreRequest,
		signal: AbortSignal,
	): Promise<FileResult<readonly { readonly error: FileError | null; readonly path: string }[]>>;
	transfer(
		request: FileTransferRequest,
		signal: AbortSignal,
	): Promise<FileResult<readonly FileTransferItem[]>>;
}
