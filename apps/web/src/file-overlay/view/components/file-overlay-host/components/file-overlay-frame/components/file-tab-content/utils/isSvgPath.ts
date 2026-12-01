import { imagePreviewMimeType } from '../../../../../../../../../code-editor';

const SVG_MIME_TYPE = 'image/svg+xml';

/** Whether a file by this name shows as its image and as the text of it. */
export function isSvgPath(path: string): boolean {
	return imagePreviewMimeType(path) === SVG_MIME_TYPE;
}
