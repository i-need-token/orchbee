import { z } from 'zod';

/**
 * The preload posts this to its own window for each drop of files the page accepted and each paste of
 * files, before the page's own listener runs, because only the preload can read such a file's path.
 */
export const DESKTOP_FILE_DROP_WINDOW_MESSAGE = 'orchbee.desktop.file-drop';

/** The longest Windows extended-length form of a path. */
const DESKTOP_FILE_DROP_PATH_LIMIT = 32_768;

/** The longest text one drop types: 1,024 paths of the longest form. */
const DESKTOP_FILE_DROP_TEXT_LIMIT = 1024 * DESKTOP_FILE_DROP_PATH_LIMIT;

export const DesktopFileDropWindowMessageSchema = z.strictObject({
	/** Where each file is, in the drop's or the paste's order; empty for one that is nowhere on disk. */
	paths: z.array(z.string().max(DESKTOP_FILE_DROP_PATH_LIMIT)).min(1),
	/** The paths as the platform's own terminal types them, ready to paste; empty for none. */
	text: z.string().max(DESKTOP_FILE_DROP_TEXT_LIMIT),
	type: z.literal(DESKTOP_FILE_DROP_WINDOW_MESSAGE),
});
