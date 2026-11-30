import type { FileTab, FileTabContents, FileTabTextDocument } from '../../file-overlay';
import type { FileResource } from '../../file-session';

/** A file to save or revert: the text document that holds its edits, and the file. */
export interface WorkbenchFileSaveTarget {
	readonly document: FileTabTextDocument;
	/** The file; a new file's is its name, keyed by its tab. */
	readonly resource: FileResource;
	/**
	 * A new file's tab, which has no file to write until Save As chooses one, as VS Code's untitled
	 * editor, and whose place the saved file then takes.
	 */
	readonly untitled?: { readonly contents: FileTabContents; readonly tabId: string } | undefined;
	/** The Workspace whose overlay shows the file. */
	readonly workspaceId: string;
}

/**
 * The file a tab saves: its own, or the file on the right of a diff, while a file tab of the
 * Workspace holds its text in a document that can write it; a new file's tab saves its own text.
 */
export function fileSaveTargetOf(
	contents: FileTabContents,
	tab: FileTab,
	workspaceId: string,
): WorkbenchFileSaveTarget | null {
	const { input } = tab;
	if (input.kind === 'untitled') {
		const document = contents.textDocument(tab.id);
		return document === null
			? null
			: {
					document,
					resource: { key: tab.id, path: input.name },
					untitled: { contents, tabId: tab.id },
					workspaceId,
				};
	}
	const side = input.kind === 'change' ? input.right : input;
	if (side.kind !== 'file') return null;
	const document = contents.textDocument(`file:${side.resource.key}`);
	return document?.writable === true ? { document, resource: side.resource, workspaceId } : null;
}
