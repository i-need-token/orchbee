import { z } from 'zod';

export const DesktopProjectFolderAcquisitionRequestIdSchema = z
	.string()
	.min(1)
	.max(128)
	.regex(/^[A-Za-z0-9:._-]+$/u)
	.brand<'DesktopProjectFolderAcquisitionRequestId'>();

const DesktopProjectFolderPathSchema = z
	.string()
	.min(1)
	.max(32_768)
	.refine((value) => !value.includes('\0'), 'Folder paths cannot contain NUL bytes.');

export const DesktopProjectFolderAcquisitionRendererCommandSchema = z.strictObject({
	/** The folder on this computer the dialog opens beside; the home folder opens without one. */
	besideFolder: DesktopProjectFolderPathSchema.optional(),
	requestId: DesktopProjectFolderAcquisitionRequestIdSchema,
	type: z.literal('desktop-project-folder-selection-requested'),
});

const DesktopProjectFolderAcquisitionFailureCodeSchema = z.enum([
	'busy',
	'dialog-failed',
	'validation-failed',
]);

const DesktopProjectFolderAcquisitionResultSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('cancelled') }),
	z.strictObject({ kind: z.literal('selected'), path: DesktopProjectFolderPathSchema }),
]);

export const DesktopProjectFolderAcquisitionMainEventSchema = z.discriminatedUnion('type', [
	z.strictObject({
		requestId: DesktopProjectFolderAcquisitionRequestIdSchema,
		result: DesktopProjectFolderAcquisitionResultSchema,
		type: z.literal('desktop-project-folder-acquisition-completed'),
	}),
	z.strictObject({
		code: DesktopProjectFolderAcquisitionFailureCodeSchema,
		requestId: DesktopProjectFolderAcquisitionRequestIdSchema,
		type: z.literal('desktop-project-folder-acquisition-failed'),
	}),
]);

export type DesktopProjectFolderAcquisitionFailureCode = z.infer<
	typeof DesktopProjectFolderAcquisitionFailureCodeSchema
>;
export type DesktopProjectFolderAcquisitionRequestId = z.infer<
	typeof DesktopProjectFolderAcquisitionRequestIdSchema
>;
export type DesktopProjectFolderAcquisitionResult = z.infer<
	typeof DesktopProjectFolderAcquisitionResultSchema
>;
