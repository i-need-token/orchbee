import { fileNameExtension, imagePreviewMimeType, mediaPreviewMimeType } from '../code-editor';

/** The media type of a stylesheet, which takes in files itself. */
export const STYLESHEET_MIME_TYPE = 'text/css';

/** What pages are made of besides images and video, by type. */
const MIME_TYPES: ReadonlyMap<string, string> = new Map([
	['css', STYLESHEET_MIME_TYPE],
	['js', 'text/javascript'],
	['m4a', 'audio/mp4'],
	['mjs', 'text/javascript'],
	['mp3', 'audio/mpeg'],
	['ogg', 'audio/ogg'],
	['otf', 'font/otf'],
	['ttf', 'font/ttf'],
	['wav', 'audio/wav'],
	['woff', 'font/woff'],
	['woff2', 'font/woff2'],
]);

/**
 * The media type a file comes into a previewed page with, or `undefined` for one that no page takes
 * in. The page's scripts can read what comes in, so only what pages are made of does: naming a key or
 * an environment file as an image gets a page nothing.
 */
export function htmlFileMimeType(path: string): string | undefined {
	return (
		MIME_TYPES.get(fileNameExtension(path)) ??
		imagePreviewMimeType(path) ??
		mediaPreviewMimeType(path)
	);
}
