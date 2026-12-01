import { z } from 'zod';

import {
	CODE_EDITOR_RENDER_WHITESPACE,
	DEFAULT_CODE_EDITOR_DISPLAY_OPTIONS,
	type CodeEditorDisplayOptions,
} from './code-editor-display';

const CODE_EDITOR_DISPLAY_STORAGE_KEY = 'orchbee:code-editor:display:v1';
const StoredCodeEditorDisplaySchema = z.strictObject({
	columnSelection: z.boolean(),
	emptyHint: z.boolean(),
	minimap: z.boolean(),
	multiCursorModifier: z.enum(['alt', 'ctrlCmd']),
	renderControlCharacters: z.boolean(),
	renderWhitespace: z.enum(CODE_EDITOR_RENDER_WHITESPACE),
	stickyScroll: z.boolean(),
});

export type CodeEditorDisplayStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** How the editors last showed on this device; VS Code's defaults without a record it can trust. */
export function readCodeEditorDisplay(
	storage: CodeEditorDisplayStorage | undefined,
): CodeEditorDisplayOptions {
	if (storage === undefined) return DEFAULT_CODE_EDITOR_DISPLAY_OPTIONS;

	try {
		const serializedValue = storage.getItem(CODE_EDITOR_DISPLAY_STORAGE_KEY);
		if (serializedValue === null) return DEFAULT_CODE_EDITOR_DISPLAY_OPTIONS;
		const result = StoredCodeEditorDisplaySchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data : DEFAULT_CODE_EDITOR_DISPLAY_OPTIONS;
	} catch {
		return DEFAULT_CODE_EDITOR_DISPLAY_OPTIONS;
	}
}

/** Keeps how the editors show. */
export function writeCodeEditorDisplay(
	storage: CodeEditorDisplayStorage | undefined,
	options: CodeEditorDisplayOptions,
): void {
	if (storage === undefined) return;

	try {
		storage.setItem(CODE_EDITOR_DISPLAY_STORAGE_KEY, JSON.stringify(options));
	} catch {
		// Device-local layout persistence is best effort and must not block the interface.
	}
}
