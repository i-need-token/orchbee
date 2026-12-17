import { fileNameExtension } from './fileNameExtension';

/** The media type of the files that the page's PDF viewer shows. */
export const PDF_MIME_TYPE = 'application/pdf';

/** The files that Chromium's own player and PDF viewer show, by type. */
const MEDIA_MIME_TYPES: ReadonlyMap<string, string> = new Map([
	['m4v', 'video/mp4'],
	['mkv', 'video/x-matroska'],
	['mov', 'video/quicktime'],
	['mp4', 'video/mp4'],
	['pdf', PDF_MIME_TYPE],
	['webm', 'video/webm'],
]);

/**
 * The media type a file opens with in the video or the PDF preview, or `undefined` for a file that
 * opens in neither. It matches the name and ignores case.
 */
export function mediaPreviewMimeType(path: string): string | undefined {
	return MEDIA_MIME_TYPES.get(fileNameExtension(path));
}
