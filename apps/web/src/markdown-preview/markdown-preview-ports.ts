import type { CodeEditorCodeLines } from '../code-editor';
import type { LinkChoice } from '../link-bar';

/** The text a preview shows, which it follows. */
export interface MarkdownPreviewText {
	get(): string;
	subscribe(listener: () => void): () => void;
}

export type MarkdownPreviewImageState =
	| { readonly kind: 'image'; readonly source: string }
	| { readonly kind: 'loading' }
	| { readonly kind: 'missing' };

/**
 * An image file a preview holds while it shows it, with its content as a `data:` address, which a
 * copied part of the preview carries along.
 */
export interface MarkdownPreviewImage {
	getState(): MarkdownPreviewImageState;
	release(): void;
	subscribe(listener: () => void): () => void;
}

/** What a preview asks of the application around it. */
export interface MarkdownPreviewPorts {
	/** Splits a code block's text into runs by what its tokens are; null for an unknown language. */
	readonly highlight: (code: string, language: string) => Promise<CodeEditorCodeLines | null>;
	/** Holds the image file that the document names; null for a name that means no file. */
	readonly holdImage: (path: string) => MarkdownPreviewImage | null;
	/** Opens an image file that the document names in a tab of its own. */
	readonly openImage: (path: string) => void;
	/** Opens what a link names outside the document. */
	readonly openLink: (href: string) => void;
	/** Shows a line of the document's text, from 0, in an editor. */
	readonly openSource: (line: number) => void;
}

/** What a message asks of the application around it. */
export interface MarkdownMessagePorts extends Pick<MarkdownPreviewPorts, 'highlight'> {
	/** Does what the person chose a link for, as `choice` tells: shows what it offers, or opens it. */
	readonly followLink: (href: string, choice: LinkChoice) => void;
	/**
	 * What is known already of whether a name names a file, which shows until `probeFile` says;
	 * undefined for a name nothing is known of.
	 */
	readonly knownFile?: ((name: string) => boolean | undefined) | undefined;
	/**
	 * Whether a name the message writes names a file, from the folder its author works in where the
	 * name is not a whole path: true for a file, false for a folder or nothing, and null where it
	 * cannot be told or once the signal aborts. Absent where nothing can tell, where no name opens.
	 */
	readonly probeFile?: ((name: string, signal: AbortSignal) => Promise<boolean | null>) | undefined;
}

/** Where a preview is scrolled. */
export interface MarkdownPreviewPosition {
	/** The line of the source at its top, from 0, and how far that line is scrolled past. */
	readonly line: number;
	readonly scrollTop: number;
}

/** Where a preview starts as it first shows its text. */
export type MarkdownPreviewStart =
	/** At a place the document names, or its start where there is none. */
	| { readonly fragment: string; readonly kind: 'fragment' }
	| { readonly kind: 'line'; readonly line: number }
	| { readonly kind: 'scroll-top'; readonly scrollTop: number };

/** What a preview's owner may do with it while it shows. */
export interface MarkdownPreviewHandle {
	/** Opens the preview's find box, which takes the keys. */
	find(): void;
	/** Gives the preview the keys, without scrolling, and its focus ring as `options` say. */
	focus(options?: FocusOptions): void;
	/** Whether the keys are in the preview. */
	hasFocus(): boolean;
	/** Renders the text and loads its images again. */
	refresh(): void;
	/** Scrolls to where a preview could start. */
	scrollTo(place: MarkdownPreviewStart): void;
}
