import type { FileResult } from './file-error';

/** The content a read saw, by VS Code's measure. */
interface FileVersion {
	readonly mtimeMs: number;
	readonly size: number;
}

/**
 * The content a text read or a save saw, which the next save names as its precondition: the file's
 * time and size, and the SHA-256 of its bytes in lowercase hex, which decides.
 */
export interface FileContentVersion extends FileVersion {
	readonly sha256: string;
}

/**
 * The text's line ending by VS Code's buffer rule: CRLF when carriage returns exceed half of all
 * line breaks, none without a break.
 */
type FileLineEnding = 'crlf' | 'lf' | 'none';

/** How a read decodes what it reads. */
export interface FileReadOptions {
	/** The encoding for content without a BOM; `utf8` when absent. */
	readonly encoding?: string | undefined;
	/** Decode content that looks binary as text anyway, as VS Code's Open Anyway does. */
	readonly forceText?: boolean | undefined;
	/**
	 * The Client's ceiling in bytes, after VS Code's confirmations: a larger file is `too-large`
	 * before any content arrives.
	 */
	readonly limit: number;
	/** Text decodes for an editor; bytes serve media previews. */
	readonly mode: 'bytes' | 'text';
}

/** What a read returns. `changed` says the file's mtime or size moved while it was read. */
export type FileContent =
	/** A text read of content that looks binary, without `forceText`: no content is sent. */
	| { readonly kind: 'binary'; readonly version: FileVersion }
	| {
			readonly bytes: Uint8Array;
			readonly changed: boolean;
			readonly kind: 'bytes';
			readonly version: FileVersion;
	  }
	| {
			readonly bom: boolean;
			readonly changed: boolean;
			readonly encoding: string;
			readonly kind: 'text';
			readonly lineEnding: FileLineEnding;
			/** The decoder's output; malformed input became U+FFFD. */
			readonly text: string;
			/** The version with the digest of the bytes the read consumed; null when none came. */
			readonly version: FileContentVersion | (FileVersion & { readonly sha256: null });
	  };

/** How much of a file's beginning to read; the read ends at whichever comes first. */
export interface FileHeadRequest {
	/** The most bytes of text, to the next chunk. */
	readonly bytes: number;
	readonly lines: number;
	readonly path: string;
}

/** The beginning of a file of any size, for a look into it. */
export type FileHead =
	/** Content that looks binary, of which none is sent. */
	| { readonly kind: 'binary'; readonly size: number }
	| {
			readonly kind: 'text';
			/** The whole file's size in bytes. */
			readonly size: number;
			/** The text from the file's start, which may run past the lines asked for. */
			readonly text: string;
			/** Whether the text reaches the file's end. */
			readonly whole: boolean;
	  };

/** What a save writes over a file. */
export interface FileWriteRequest {
	/** Starts UTF-8 with a byte order mark; UTF-16 always starts with one, other encodings never. */
	readonly bom: boolean;
	readonly encoding: string;
	readonly path: string;
	/**
	 * What the file must be for the save to replace it: the version the editor last read or wrote,
	 * which it must still have unless it already holds the new text; `create`, nothing at the path;
	 * or `none`, whatever is there, as VS Code's Overwrite.
	 */
	readonly precondition: FileContentVersion | 'create' | 'none';
	/** Whether Local History records it, as it does every save; a copy of another file is none. */
	readonly recorded?: boolean | undefined;
	/** A fresh ID of 32 lowercase hex digits, under which the backend keeps the outcome. */
	readonly requestId: string;
	readonly text: string;
	/** Clears the file's read-only attribute or owner write bit first, as Overwrite does. */
	readonly unlock?: boolean | undefined;
}

/** What a save wrote. */
export interface FileWritten {
	/** The characters the encoding cannot represent, each written as `?`. */
	readonly replaced: number;
	/** The version the next save names. */
	readonly version: FileContentVersion;
}

/** Reading and saving a Workspace's files. */
export interface FileContentPort {
	/**
	 * The encoding a file's content suggests, as VS Code guesses one for its encoding picks; null where
	 * it suggests none, as plain ASCII does.
	 */
	guessEncoding(path: string, signal: AbortSignal): Promise<FileResult<string | null>>;
	/** Reads a file, or with `history` the content that Local History entry of the file keeps. */
	read(
		request: FileReadOptions & { readonly history?: string | undefined; readonly path: string },
		signal: AbortSignal,
	): Promise<FileResult<FileContent>>;
	/** Reads a text file's first lines in UTF-8 and leaves the rest of the file unread. */
	readHead(request: FileHeadRequest, signal: AbortSignal): Promise<FileResult<FileHead>>;
	/**
	 * Saves text over a file in its encoding, which Local History records; a session without the
	 * `files-edit` capability refuses.
	 */
	write(request: FileWriteRequest, signal: AbortSignal): Promise<FileResult<FileWritten>>;
}
