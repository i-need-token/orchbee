import { imagePreviewMimeType, mediaPreviewMimeType, PDF_MIME_TYPE } from '../code-editor';
import { isMarkdownDocumentPath } from '../markdown-preview';

/** What shows a file in place of its text. */
export type FilePreview =
	| 'html-preview'
	| 'image-preview'
	| 'markdown-preview'
	| 'pdf-preview'
	| 'video-preview';

/** A preview drawn from its file's text, whose unsaved edits it follows. */
export type FileTextPreview = Extract<FilePreview, 'html-preview' | 'markdown-preview'>;

/** The two ways to show a file that has both a preview and a text. */
export type FileView = 'code' | 'preview';

/** The kinds of files that show either way. */
export const FILE_VIEW_KINDS = ['html', 'markdown', 'svg'] as const;

export type FileViewKind = (typeof FILE_VIEW_KINDS)[number];

const SVG_MIME_TYPE = 'image/svg+xml';

/**
 * The preview a file opens in by its name, as a file that has one is mostly opened to be looked at;
 * null for a file that opens in the text editor.
 */
export function filePreviewOf(path: string): FilePreview | null {
	if (isMarkdownDocumentPath(path)) return 'markdown-preview';
	if (/\.html?$/iu.test(path)) return 'html-preview';
	if (imagePreviewMimeType(path) !== undefined) return 'image-preview';
	const media = mediaPreviewMimeType(path);
	if (media === undefined) return null;
	return media === PDF_MIME_TYPE ? 'pdf-preview' : 'video-preview';
}

/** Whether a file is an HTML page by its name, which opens as a web page too. */
export function isWebPageFile(path: string): boolean {
	return /\.(?:html?|xhtml)$/iu.test(path);
}

/** Whether a preview is drawn from its file's text. */
export function isFileTextPreview(preview: string | null | undefined): preview is FileTextPreview {
	return preview === 'html-preview' || preview === 'markdown-preview';
}

/** The kind of file that shows as its preview and as its code; null for one that shows one way. */
export function fileViewKind(path: string): FileViewKind | null {
	switch (filePreviewOf(path)) {
		case 'html-preview':
			return 'html';
		case 'image-preview':
			return imagePreviewMimeType(path) === SVG_MIME_TYPE ? 'svg' : null;
		case 'markdown-preview':
			return 'markdown';
		case 'pdf-preview':
		case 'video-preview':
		case null:
			return null;
	}
}
