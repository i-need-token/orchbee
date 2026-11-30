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

/** The page's number for one Save As dialog, which Main's answer names. */
const DesktopSaveAsIdSchema = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);

/** Main's number for one question about a reload, which the page's answer names. */
const DesktopReloadIdSchema = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);

/** How long the unsaved edits a page leaves may be as it encodes them, in UTF-16 code units. */
export const DESKTOP_HELD_EDITS_MAXIMUM_LENGTH = 16 * 1024 * 1024;

/** A page's unsaved edits, which only the page encodes and decodes. */
const DesktopHeldEditsSchema = z.string().min(1).max(DESKTOP_HELD_EDITS_MAXIMUM_LENGTH);

/**
 * What the page sends Main over the file-host port for the File Bar: for files of a Worker on this
 * computer, to show a file or folder selected in the system's file manager, as VS Code's Reveal in
 * File Explorer does, or to ask for a file to save as in the system's Save As dialog, starting at a
 * path, as VS Code's Save As does for a local file; whether it holds unsaved edits, each time that
 * changes; its answers to a question about a quit and to one about a reload; the unsaved edits it
 * leaves to the window's next document as it ends, null without any, which Main keeps in memory
 * alone while the window lives, as VS Code's hot exit keeps them over a reload; and that it took the
 * ones Main handed back. Each later request joins this union under its own `type`.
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
	z.strictObject({
		defaultPath: DesktopFileHostPathSchema,
		saveAsId: DesktopSaveAsIdSchema,
		type: z.literal('desktop-file-host-save-as-requested'),
	}),
	z.strictObject({
		proceed: z.boolean(),
		reloadId: DesktopReloadIdSchema,
		type: z.literal('desktop-file-host-reload-answered'),
	}),
	z.strictObject({
		edits: DesktopHeldEditsSchema.nullable(),
		type: z.literal('desktop-file-host-edits-left'),
	}),
	z.strictObject({ type: z.literal('desktop-file-host-edits-taken') }),
]);

/**
 * What Main sends the page over the same port: a quit, or a close of the window that ends its
 * document, which waits while the page holds unsaved edits, as VS Code asks before it quits, and
 * which the page answers once, saying whether it may go ahead; a reload Main is about to do by
 * itself, which the page answers the same way; the path a Save As dialog chose, null when the person
 * cancelled it or another dialog was open; and, as the document connects, the unsaved edits the
 * window's last document left.
 */
export const DesktopFileHostMainMessageSchema = z.discriminatedUnion('type', [
	z.strictObject({
		quitId: DesktopQuitIdSchema,
		type: z.literal('desktop-file-host-quit-requested'),
	}),
	z.strictObject({
		path: DesktopFileHostPathSchema.nullable(),
		saveAsId: DesktopSaveAsIdSchema,
		type: z.literal('desktop-file-host-save-as-answered'),
	}),
	z.strictObject({
		reloadId: DesktopReloadIdSchema,
		type: z.literal('desktop-file-host-reload-requested'),
	}),
	z.strictObject({
		edits: DesktopHeldEditsSchema,
		type: z.literal('desktop-file-host-edits-returned'),
	}),
]);

export type DesktopFileHostMainMessage = z.infer<typeof DesktopFileHostMainMessageSchema>;
export type DesktopFileHostRendererMessage = z.infer<typeof DesktopFileHostRendererMessageSchema>;
