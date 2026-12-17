import type { FileBytesDocumentState } from '../code-editor';
import type { FileResource } from '../file-session';

/** The text a preview shows as a page, which it follows. */
export interface HtmlPreviewText {
	get(): string;
	subscribe(listener: () => void): () => void;
}

/** A file that a page takes in, held while the page shows. */
export interface HtmlPreviewFile {
	readonly document: {
		getState(): FileBytesDocumentState;
		subscribe(listener: () => void): () => void;
	};
	release(): void;
}

/** What a preview asks of the application around it. */
export interface HtmlPreviewPorts {
	/** Holds a file that the page takes in. */
	readonly holdFile: (resource: FileResource) => HtmlPreviewFile;
	/**
	 * The file that `path` means in the page, or in one of its stylesheets, `from`; null where it means
	 * none.
	 */
	readonly locateFile: (
		path: string,
		from: FileResource | null,
		signal: AbortSignal,
	) => Promise<FileResource | null>;
	/** Opens what a link names outside the page. */
	readonly openLink: (href: string) => void;
}

/** What a preview's owner may do with it while it shows. */
export interface HtmlPreviewHandle {
	/** Gives the page the keys, and its focus ring as `options` say. */
	focus(options?: FocusOptions): void;
	/** Shows the page again from its text and its files, where the person is in it. */
	refresh(): void;
}
