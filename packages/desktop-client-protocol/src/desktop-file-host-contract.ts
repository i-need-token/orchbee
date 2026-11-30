import { z } from 'zod';

/**
 * A path on this computer, in its system's own form: without NUL, at most the length of the
 * longest Windows extended-length path. Main also requires it to be absolute.
 */
const DesktopFileHostPathSchema = z
	.string()
	.min(1)
	.max(32_768)
	.refine((value) => !value.includes('\0'), 'Paths cannot contain NUL bytes.');

/** Main's number for one question about a quit, which the page's answer names. */
const DesktopQuitIdSchema = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);

/**
 * What the page sends Main over the file-host port for the File Bar: for files of a Worker on this
 * computer, to show a file or folder selected in the system's file manager, as VS Code's Reveal in
 * File Explorer does; whether it holds unsaved edits, each time that changes; and its answer to a
 * question about a quit. Each later request joins this union under its own `type`.
 */
export const DesktopFileHostRendererMessageSchema = z.discriminatedUnion('type', [
	z.strictObject({
		path: DesktopFileHostPathSchema,
		type: z.literal('desktop-file-host-reveal-requested'),
	}),
	z.strictObject({
		type: z.literal('desktop-file-host-unsaved-changed'),
		unsaved: z.boolean(),
	}),
	z.strictObject({
		proceed: z.boolean(),
		quitId: DesktopQuitIdSchema,
		type: z.literal('desktop-file-host-quit-answered'),
	}),
]);

/**
 * What Main sends the page over the same port: a quit, or a close of the window that ends its
 * document, which waits while the page holds unsaved edits, as VS Code asks before it quits. The
 * page answers each one once, saying whether it may go ahead.
 */
export const DesktopFileHostMainMessageSchema = z.discriminatedUnion('type', [
	z.strictObject({
		quitId: DesktopQuitIdSchema,
		type: z.literal('desktop-file-host-quit-requested'),
	}),
]);

export type DesktopFileHostMainMessage = z.infer<typeof DesktopFileHostMainMessageSchema>;
export type DesktopFileHostRendererMessage = z.infer<typeof DesktopFileHostRendererMessageSchema>;
