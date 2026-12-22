import { z } from 'zod';

/**
 * The page posts the language it shows to its own window, and the preload forwards it to Main on
 * this channel, so the menus Main opens in the window speak it too.
 */
export const DESKTOP_WINDOW_LANGUAGE_WINDOW_MESSAGE = 'orchbee.desktop.window-language';
export const DESKTOP_WINDOW_LANGUAGE_IPC_CHANNEL = 'orchbee.desktop.window-language';

/** A language tag such as `zh-CN`, as the document's `lang` holds it. */
export const DesktopWindowLanguageSchema = z
	.string()
	.regex(/^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8}){0,3}$/u);

/** The language the page shows, sent whenever it changes. */
export const DesktopWindowLanguageWindowMessageSchema = z.strictObject({
	language: DesktopWindowLanguageSchema,
	type: z.literal(DESKTOP_WINDOW_LANGUAGE_WINDOW_MESSAGE),
});
