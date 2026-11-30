import type { FileResult } from './file-error';
import type { FileEntry } from './file-tree-port';

/** A page of a folder's entries, as a picker lists any folder of the machine. */
interface FilePickerPage {
	/** The page to continue from; null after the last one. */
	readonly cursor: string | null;
	readonly entries: readonly FileEntry[];
}

/** A picker open on the Workspace's machine: where it starts, and the folders it lists. */
export interface FilePicker {
	/** The person's home directory on that machine. */
	readonly home: string;
	/** The root of each filesystem, `/` or a drive's `C:\`. */
	readonly roots: readonly string[];
	/** Closes the picker, which lists nothing more; closing it again does nothing. */
	close(): void;
	/** A page of any folder's entries, the first unless a cursor names a later one. */
	list(
		path: string,
		cursor: string | null,
		signal: AbortSignal,
	): Promise<FileResult<FilePickerPage>>;
}

/**
 * Pickers that browse the whole machine for a Save As destination; only with `files-edit`. The
 * backend closes a picker ten minutes after its last request.
 */
export interface FilePickerPort {
	open(signal: AbortSignal): Promise<FileResult<FilePicker>>;
}
