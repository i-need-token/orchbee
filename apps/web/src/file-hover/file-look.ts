import type { CodeEditorCodeLines } from '../code-editor';

/** What a look says of a file that it does not show. */
export type FileLookNoteKind =
	| 'archive'
	| 'audio'
	| 'binary'
	| 'empty'
	| 'pdf'
	| 'program'
	| 'tooLarge'
	| 'unreadableImage'
	| 'video';

/** The lines of a file that a link names, from 1. */
export interface FileLinkLines {
	readonly from: number;
	readonly to: number;
}

/** What a look shows of what is in a file. */
export type FileLookContent =
	| { readonly kind: 'note'; readonly note: FileLookNoteKind; readonly size: number }
	| {
			/** An address of the whole picture, which goes with the look. */
			readonly address: string;
			/** How large it shows, in pixels. */
			readonly height: number;
			readonly width: number;
			readonly kind: 'picture';
			/** How many pixels it has; null for a drawing, which has none. */
			readonly pixels: { readonly height: number; readonly width: number } | null;
			readonly size: number;
	  }
	| {
			/** The number of the first line. */
			readonly first: number;
			readonly kind: 'text';
			readonly lines: CodeEditorCodeLines;
			/** The lines the link names; null where it names none, or none that are there. */
			readonly named: FileLinkLines | null;
	  };

/** A look into a file: which file it is, and what is in it. */
export interface FileLook {
	readonly content: FileLookContent;
	/** Its folder, from the root of the Workspace's files where it lies below that; empty right in it. */
	readonly folder: string;
	readonly name: string;
	/** Its whole path, which its icon goes by. */
	readonly path: string;
}
