import { stat } from 'node:fs/promises';
import { basename, extname, isAbsolute } from 'node:path';

import {
	DESKTOP_OPENED_FILES_MAXIMUM,
	type DesktopOpenedFile,
} from '@orchbee/desktop-client-protocol';
import { dialog, nativeImage, type BrowserWindow, type NativeImage } from 'electron';

/** The images an Agent reads as pictures, by their extensions, which the input box shows small. */
const IMAGE_EXTENSIONS: ReadonlySet<string> = new Set([
	'.bmp',
	'.gif',
	'.jpeg',
	'.jpg',
	'.png',
	'.webp',
]);
/** The side of an image's square picture, in pixels: about three times what the input box shows. */
const PICTURE_SIDE = 64;
/** The largest image decoded whole for its picture where the system draws none, as on Linux. */
const DECODED_BYTES = 20 * 1024 * 1024;

/** The middle square of `image`, made small, as a PNG `data:` URL; null for an empty image. */
function squarePicture(image: NativeImage): string | null {
	const { height, width } = image.getSize();
	const side = Math.min(height, width);
	if (image.isEmpty() || side === 0) return null;
	const middle = image.crop({
		height: side,
		width: side,
		x: Math.floor((width - side) / 2),
		y: Math.floor((height - side) / 2),
	});
	const small =
		side > PICTURE_SIDE
			? middle.resize({ height: PICTURE_SIDE, quality: 'good', width: PICTURE_SIDE })
			: middle;
	return small.toDataURL();
}

/** A small square picture of the image at `path`; null for another file, or one not drawn here. */
async function pictureOf(path: string): Promise<string | null> {
	if (!IMAGE_EXTENSIONS.has(extname(path).toLowerCase())) return null;
	try {
		if (process.platform !== 'linux') {
			const side = PICTURE_SIDE * 4;
			return squarePicture(
				await nativeImage.createThumbnailFromPath(path, { height: side, width: side }),
			);
		}
		const { size } = await stat(path);
		return size > DECODED_BYTES ? null : squarePicture(nativeImage.createFromPath(path));
	} catch {
		return null;
	}
}

/**
 * Shows the system's dialog for opening files over `window`, starting in `defaultPath` where it is
 * given, for the person to pick any number of files of any kind; answers each one's path and name,
 * and for an image a small picture of it, or null when the person picked none.
 */
export async function showOpenFilesDialog(
	window: BrowserWindow,
	defaultPath: string | undefined,
): Promise<readonly DesktopOpenedFile[] | null> {
	const { canceled, filePaths } = await dialog.showOpenDialog(window, {
		...(defaultPath === undefined ? {} : { defaultPath }),
		properties: ['openFile', 'multiSelections'],
	});
	const picked = filePaths
		.filter((path) => isAbsolute(path))
		.slice(0, DESKTOP_OPENED_FILES_MAXIMUM);
	if (canceled || picked.length === 0) return null;
	return Promise.all(
		picked.map(async (path) => ({
			image: await pictureOf(path),
			name: basename(path) || path,
			path,
		})),
	);
}
