import { z } from 'zod';

import { DesktopWebPageIdSchema } from './desktop-web-pages-contract';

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

/** The page's number for one dialog for opening files, which Main's answer names. */
const DesktopOpenIdSchema = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);

/** The most files one answer of the dialog for opening files names; the rest are left out. */
export const DESKTOP_OPENED_FILES_MAXIMUM = 4096;

/**
 * A file the person picked in the dialog for opening files: its path, its name, and for an image a
 * small square picture of it as a PNG `data:` URL, null for any other file or an image this
 * computer cannot draw.
 */
const DesktopOpenedFileSchema = z.strictObject({
	image: z
		.string()
		.max(1024 * 1024)
		.regex(/^data:image\/png;base64,[A-Za-z0-9+/]*={0,2}$/u)
		.nullable(),
	name: z.string().min(1).max(4096),
	path: DesktopFileHostPathSchema,
});

/** Main's number for one question about a reload, which the page's answer names. */
const DesktopReloadIdSchema = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);

/** How long the unsaved edits a page leaves may be as it encodes them, in UTF-16 code units. */
export const DESKTOP_HELD_EDITS_MAXIMUM_LENGTH = 16 * 1024 * 1024;

/** A page's unsaved edits, which only the page encodes and decodes. */
const DesktopHeldEditsSchema = z.string().min(1).max(DESKTOP_HELD_EDITS_MAXIMUM_LENGTH);
/** The page's number for one download, for one of its steps or for one of the files it writes. */
const DesktopDownloadIdSchema = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);

/** A line of text a system dialog shows. */
const DesktopDialogTextSchema = z.string().min(1).max(4096);

/** Where a step acts, by the names below the item; none for the item itself. */
const DesktopDownloadNamesSchema = z.array(z.string().max(4096)).max(4096);

/**
 * One step of a download, which Main takes in order: a folder is made, a file is opened, takes its
 * content and ends, or goes when its content does not come whole, and the item is put in its place once
 * all of it arrived.
 */
const DesktopDownloadStepSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('folder'), names: DesktopDownloadNamesSchema }),
	z.strictObject({
		file: DesktopDownloadIdSchema,
		kind: z.literal('file'),
		names: DesktopDownloadNamesSchema,
	}),
	z.strictObject({
		data: z.custom<Uint8Array>((value) => value instanceof Uint8Array),
		file: DesktopDownloadIdSchema,
		kind: z.literal('data'),
	}),
	z.strictObject({ file: DesktopDownloadIdSchema, kind: z.literal('end') }),
	z.strictObject({ file: DesktopDownloadIdSchema, kind: z.literal('drop') }),
	z.strictObject({ kind: z.literal('finish') }),
]);

/** A key and the modifiers held with it, by its place on the keyboard as `KeyboardEvent.code` names it. */
const DesktopFrameKeySchema = z.strictObject({
	alt: z.boolean(),
	code: z.string().regex(/^[A-Za-z0-9]{1,32}$/u),
	control: z.boolean(),
	meta: z.boolean(),
	shift: z.boolean(),
});

/** Why this computer did not take a step of a download, named as the files backend names failures. */
const DesktopDownloadFailureSchema = z.enum([
	'busy',
	'cancelled',
	'disk-full',
	'exists',
	'failed',
	'invalid-name',
	'not-found',
	'permission-denied',
	'read-only',
]);

/**
 * What the page sends Main over the file-host port for the File Bar: for files of a Worker on this
 * computer, to show a file or folder selected in the system's file manager, as VS Code's Reveal in
 * File Explorer does, or to ask for a file to save as in the system's Save As dialog, starting at a
 * path, as VS Code's Save As does for a local file; for files of a Worker elsewhere, to ask where to
 * download one, in the system's save dialog, then each step of the download, or its end before it
 * finished; for an Agent's conversation on this computer, to pick any number of files in the
 * system's dialog for opening files, starting in a folder, for the message to name each by its
 * path; whether it holds unsaved work, each time that changes; its answers to a question about a
 * quit and to one about a reload; the unsaved edits it leaves to the window's next document as it
 * ends, null without any, which Main keeps in memory alone while the window lives, as VS Code's hot
 * exit keeps them over a reload; that it took the ones Main handed back; and, whichever Worker's files
 * they are, to bring the window to the front, as VS Code does for files dropped on it, and the keys it
 * keeps while a frame of its own, which shows an HTML or a PDF file, has the keyboard. Each later request
 * joins this union under its own `type`.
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
	z.strictObject({
		button: DesktopDialogTextSchema,
		downloadId: DesktopDownloadIdSchema,
		name: DesktopDialogTextSchema,
		title: DesktopDialogTextSchema,
		type: z.literal('desktop-file-host-download-requested'),
	}),
	z.strictObject({
		downloadId: DesktopDownloadIdSchema,
		step: DesktopDownloadStepSchema,
		stepId: DesktopDownloadIdSchema,
		type: z.literal('desktop-file-host-download-step'),
	}),
	z.strictObject({
		downloadId: DesktopDownloadIdSchema,
		type: z.literal('desktop-file-host-download-cancelled'),
	}),
	z.strictObject({ type: z.literal('desktop-file-host-focus-requested') }),
	z.strictObject({
		keys: z.array(DesktopFrameKeySchema).max(512),
		type: z.literal('desktop-file-host-frame-keys-changed'),
	}),
	z.strictObject({
		/** The folder the dialog starts in; without one it starts where the system's dialog does. */
		defaultPath: DesktopFileHostPathSchema.optional(),
		openId: DesktopOpenIdSchema,
		type: z.literal('desktop-file-host-open-requested'),
	}),
]);

/**
 * What Main sends the page over the same port: a quit, or a close of the window that ends its
 * document, which waits while the page holds unsaved work or a web page asked before it was left,
 * as VS Code asks before it quits, and which the page answers once, saying whether it may go ahead;
 * a reload Main is about to do by itself, which the page answers the same way; the path a Save As
 * dialog chose, null when the person cancelled it or another dialog was open; the files a dialog
 * for opening files picked, null on the same terms; whether the person chose where a download goes,
 * which Main alone knows; how each step of one ended; as the document connects, the unsaved edits
 * the window's last document left; and a key pressed in a frame of the page, which the page itself
 * does not hear.
 */
export const DesktopFileHostMainMessageSchema = z.discriminatedUnion('type', [
	z.strictObject({
		pages: z.array(DesktopWebPageIdSchema).max(4096).optional(),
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
	z.strictObject({
		chosen: z.boolean(),
		downloadId: DesktopDownloadIdSchema,
		type: z.literal('desktop-file-host-download-answered'),
	}),
	z.strictObject({
		failure: DesktopDownloadFailureSchema.nullable(),
		stepId: DesktopDownloadIdSchema,
		type: z.literal('desktop-file-host-download-stepped'),
	}),
	z.strictObject({
		key: DesktopFrameKeySchema.extend({ name: z.string(), repeat: z.boolean() }),
		type: z.literal('desktop-file-host-frame-key-pressed'),
	}),
	z.strictObject({
		files: z.array(DesktopOpenedFileSchema).min(1).max(DESKTOP_OPENED_FILES_MAXIMUM).nullable(),
		openId: DesktopOpenIdSchema,
		type: z.literal('desktop-file-host-open-answered'),
	}),
]);

export type DesktopDownloadFailure = z.infer<typeof DesktopDownloadFailureSchema>;
export type DesktopDownloadStep = z.infer<typeof DesktopDownloadStepSchema>;
export type DesktopFrameKey = Readonly<z.infer<typeof DesktopFrameKeySchema>>;
export type DesktopOpenedFile = z.infer<typeof DesktopOpenedFileSchema>;
export type DesktopFileHostMainMessage = z.infer<typeof DesktopFileHostMainMessageSchema>;
export type DesktopFileHostRendererMessage = z.infer<typeof DesktopFileHostRendererMessageSchema>;
