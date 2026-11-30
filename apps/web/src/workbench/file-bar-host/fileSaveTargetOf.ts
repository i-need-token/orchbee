import type { FileTab, FileTabContents, FileTabTextDocument } from '../../file-overlay';
import type { FileResource } from '../../file-session';

/** A file to save or revert: the text document that holds its edits, and the file. */
export interface WorkbenchFileSaveTarget {
	readonly document: FileTabTextDocument;
	readonly resource: FileResource;
	/** The Workspace whose overlay shows the file. */
	readonly workspaceId: string;
}

/**
 * The file a tab saves: its own, or the file on the right of a diff, while a file tab of the
 * Workspace holds its text in a document that can write it.
 */
export function fileSaveTargetOf(
	contents: FileTabContents,
	tab: FileTab,
	workspaceId: string,
): WorkbenchFileSaveTarget | null {
	const { input } = tab;
	const side = input.kind === 'change' ? input.right : input;
	if (side.kind !== 'file') return null;
	const document = contents.textDocument(`file:${side.resource.key}`);
	return document?.writable === true ? { document, resource: side.resource, workspaceId } : null;
}
