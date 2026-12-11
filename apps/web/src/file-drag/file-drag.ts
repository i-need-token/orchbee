import type { FilePathRules } from '../file-session';
import { PointerDragKind } from '../pointer-drag';

/** A file that a drag carries. */
export interface FileDragFile {
	readonly path: string;
	/** What it opens with selected, its lines and columns from 1, as a match of a search. */
	readonly selection?:
		| {
				readonly endColumn: number;
				readonly endLineNumber: number;
				readonly startColumn: number;
				readonly startLineNumber: number;
		  }
		| undefined;
}

/** What a drag of files and folders from the File Bar's views carries. */
export interface FileDrag {
	/** Those of them that are files, which the file overlay opens. */
	readonly files: readonly FileDragFile[];
	/** The files and folders, as absolute paths in their machine's spelling, in their view's order. */
	readonly paths: readonly string[];
	/** How the machine that holds them spells and compares paths. */
	readonly rules: FilePathRules;
	/**
	 * The terminal, by its Presentation, whose files they are, those of the machine that runs it, where
	 * the file overlay opens them; null for the Workspace's own.
	 */
	readonly terminal: string | null;
	/** The Workspace whose view they are dragged from. */
	readonly workspaceId: string;
}

/**
 * Drags of the File Bar's files and folders, which a terminal takes as their paths and the file
 * overlay as files to open.
 */
export const FILE_DRAG = new PointerDragKind<FileDrag>();
