import { z } from 'zod';

/**
 * A text document's unsaved text with what a save writes it by, as VS Code's backup of a model keeps
 * it: the encoding the file was read in, the one Reopen with Encoding chose, the line break of the
 * model's lines, and the version of the file the text was edited from.
 */
export const CodeEditorHeldTextSchema = z.strictObject({
	bom: z.boolean(),
	chosenEncoding: z.string().nullable(),
	deleted: z.boolean(),
	encoding: z.string(),
	lineBreak: z.enum(['crlf', 'lf']),
	text: z.string(),
	version: z.strictObject({ mtimeMs: z.number(), sha256: z.string(), size: z.number() }).nullable(),
});

export type CodeEditorHeldText = z.output<typeof CodeEditorHeldTextSchema>;

const PositionSchema = z.object({ column: z.number(), lineNumber: z.number() });

/** Where a text editor was left, as Monaco's `saveViewState` gives it. */
export const CodeEditorHeldViewStateSchema = z.object({
	contributionsState: z.record(z.string(), z.unknown()),
	cursorState: z.array(
		z.object({
			inSelectionMode: z.boolean(),
			position: PositionSchema,
			selectionStart: PositionSchema,
		}),
	),
	viewState: z.object({
		firstPosition: PositionSchema,
		firstPositionDeltaTop: z.number(),
		scrollLeft: z.number(),
	}),
});
