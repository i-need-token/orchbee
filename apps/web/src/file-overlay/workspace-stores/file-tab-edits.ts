import { z } from 'zod';

import { CodeEditorHeldTextSchema, CodeEditorHeldViewStateSchema } from '../../code-editor';

const ResourceSchema = z.strictObject({ key: z.string().min(1), path: z.string().min(1) });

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
		z.strictObject({ kind: z.literal('file'), resource: ResourceSchema }),
		z.strictObject({
			kind: z.literal('search-editor'),
			number: z.number().int().min(1),
			search: z.strictObject({
				caseSensitive: z.boolean(),
				contextLines: z.number().int().min(0),
				excludes: z.string(),
				includes: z.string(),
				only: z.literal('open-editors').nullable().default(null),
				pattern: z.string(),
				regex: z.boolean(),
				showDetails: z.boolean(),
				useExcludeSettings: z.boolean(),
				wholeWord: z.boolean(),
			}),
		}),
		z.strictObject({ kind: z.literal('search-file'), resource: ResourceSchema }),
		z.strictObject({ kind: z.literal('untitled'), name: z.string().min(1) }),
	]),
	/** The machine of the tab's files where that is not its Workspace's. */
	machine: z
		.string()
		.regex(/^(?:local|[0-9a-f]{32})$/u)
		.optional(),
	sticky: z.boolean(),
	/** The terminal whose files the tab shows, by its Presentation; absent for its Workspace's own. */
	terminal: z
		.string()
		.regex(/^[0-9a-f]{32}$/u)
		.optional(),
	text: CodeEditorHeldTextSchema,
	viewState: CodeEditorHeldViewStateSchema.nullable(),
});

export type FileTabEdits = z.output<typeof FileTabEditsSchema>;
