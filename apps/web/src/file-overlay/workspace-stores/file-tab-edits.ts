import { z } from 'zod';

import { CodeEditorHeldTextSchema, CodeEditorHeldViewStateSchema } from '../../code-editor';

/**
 * One tab's unsaved edits as the overlay that shows it next takes them, as VS Code's hot exit keeps a
 * window's: its text, where its editor was left and its place in the row.
 */
export const FileTabEditsSchema = z.strictObject({
	active: z.boolean(),
	/** Whether the text editor shows the file whatever its name, by Open in Text Editor. */
	asText: z.boolean(),
	index: z.number().int().min(0),
	input: z.discriminatedUnion('kind', [
		z.strictObject({
			kind: z.literal('file'),
			resource: z.strictObject({ key: z.string().min(1), path: z.string().min(1) }),
		}),
		z.strictObject({ kind: z.literal('untitled'), name: z.string().min(1) }),
	]),
	sticky: z.boolean(),
	text: CodeEditorHeldTextSchema,
	viewState: CodeEditorHeldViewStateSchema.nullable(),
});

export type FileTabEdits = z.output<typeof FileTabEditsSchema>;
