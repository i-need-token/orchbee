import { z } from 'zod';

import type { FileTabInput, FileTabRestorableInput } from '../file-tab-inputs';
import { FILE_TAB_RESTORABLE_INPUT_SCHEMAS } from './file-tab-input-schemas';
import { fileTabId, restorableInput } from './file-tabs';

/** The longest `editor` text a file content holds, as the Session bounds it: 8 KiB of UTF-8. */
const MAXIMUM_EDITOR_TEXT_BYTES = 8 * 1024;

/**
 * What a file content's `editor` text holds: the view it shows, as a tab's restorable input names it,
 * under a version so a later Client can read an earlier one's. Where the view is placed, which editor
 * a file shows in, and how far it is scrolled are each window's own and stay out.
 */
const FileContentEditorSchema = z.strictObject({
	input: z.discriminatedUnion('kind', [...FILE_TAB_RESTORABLE_INPUT_SCHEMAS]),
	v: z.literal(1),
});

/** JSON with each object's keys in order, so one view always writes one text. */
function canonicalJson(value: unknown): string {
	return JSON.stringify(value, (_key, member: unknown) => {
		if (member === null || typeof member !== 'object' || Array.isArray(member)) return member;
		const entries: [string, unknown][] = Object.entries(member);
		entries.sort(([left], [right]) => (left < right ? -1 : 1));
		return Object.fromEntries(entries);
	});
}

/**
 * The `editor` text of a file content that shows `input`: equal for one view however it was
 * reached, since the Session takes a file content of the same machine with equal text for the same
 * view. Null for a view a later run cannot show again, as a new file's text, Git's output and a
 * commit's message live in memory alone, and for one whose text is longer than the Session holds,
 * such as a search with long patterns: those stay out of Panels.
 */
export function encodeFileContentEditor(input: FileTabInput): string | null {
	const restorable = restorableInput(input);
	if (restorable === null) return null;
	const parsed = FileContentEditorSchema.safeParse({ input: restorable, v: 1 });
	if (!parsed.success) return null;
	const text = canonicalJson(parsed.data);
	return new TextEncoder().encode(text).length <= MAXIMUM_EDITOR_TEXT_BYTES ? text : null;
}

/**
 * The view a file content's `editor` text names; null for text this Client cannot read, written by
 * a later one or by hand, which the content then shows as a file it cannot open.
 */
function decodeFileContentEditor(text: string): FileTabRestorableInput | null {
	try {
		const parsed = FileContentEditorSchema.safeParse(JSON.parse(text));
		return parsed.success ? parsed.data.input : null;
	} catch {
		return null;
	}
}

/** A file content of the Workspace as this Client's tab of it reads it. */
interface FileContentTab {
	/** The tab's id, the same for every content that names one view on one machine. */
	readonly id: string;
	readonly input: FileTabRestorableInput;
	/** The machine of its files where that is not the Workspace's. */
	readonly machine: string | undefined;
}

/**
 * The tab that shows a file content of a Workspace on `workspaceMachine`; null for a content whose
 * `editor` text this Client cannot read, or that has none yet.
 */
export function fileContentTab(
	content: { readonly editor: string | null; readonly machine: string },
	workspaceMachine: string,
): FileContentTab | null {
	if (content.editor === null) return null;
	const input = decodeFileContentEditor(content.editor);
	if (input === null) return null;
	const machine = content.machine === workspaceMachine ? undefined : content.machine;
	return { id: fileTabId(input, machine), input, machine };
}
