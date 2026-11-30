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

/**
 * What the page asks Main over the file-host port for the File Bar, for files of a Worker on this
 * computer: to show a file or folder selected in the system's file manager, as VS Code's Reveal in
 * File Explorer does. Each later request joins this union under its own `type`.
 */
export const DesktopFileHostRendererMessageSchema = z.discriminatedUnion('type', [
	z.strictObject({
		path: DesktopFileHostPathSchema,
		type: z.literal('desktop-file-host-reveal-requested'),
	}),
]);

export type DesktopFileHostRendererMessage = z.infer<typeof DesktopFileHostRendererMessageSchema>;
