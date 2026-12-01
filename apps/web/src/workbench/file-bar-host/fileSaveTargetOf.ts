import {
	fileTabFile,
	type FileTab,
	type FileTabContents,
	type FileTabTextDocument,
} from '../../file-overlay';
import type { FileResource } from '../../file-session';

/** A file to save or revert: the text document that holds its edits, and the file. */
export interface WorkbenchFileSaveTarget {
	readonly document: FileTabTextDocument;
	/** The file; a new file's, or a new search editor's, is its name, keyed by its tab. */
	readonly resource: FileResource;
	/**
	 * A search editor's tab that shows the file, whose save writes it whatever the disk holds, and whose
	 * Save As starts at the name its search suggests, as VS Code's do.
	 */
	readonly searchFile?:
		| {
				readonly contents: FileTabContents;
				readonly fileName: string;
				readonly tabId: string;
		  }
		| undefined;
	/**
	 * A new file's tab, or a new search editor's, which has no file to write until Save As chooses one,
	 * as VS Code's untitled editors, and whose place the saved file then takes.
	 */
	readonly untitled?: { readonly contents: FileTabContents; readonly tabId: string } | undefined;
	/** The Workspace whose overlay shows the file. */
	readonly workspaceId: string;
}

/**
 * The file a tab saves: its own, or the file on the right of a diff, while a tab of the Workspace
 * holds its text in a document that can write it; a new file's tab saves its own text, and a search
 * editor's its search and results.
 */
export function fileSaveTargetOf(
	contents: FileTabContents,
	tab: FileTab,
	workspaceId: string,
): WorkbenchFileSaveTarget | null {
	const { input } = tab;
	if (input.kind === 'untitled' || input.kind === 'search-editor') {
		const document = contents.textDocument(tab.id);
		const name = input.kind === 'untitled' ? input.name : contents.searchEditor(tab.id)?.fileName;
		return document === null || name === undefined
			? null
			: {
					document,
					resource: { key: tab.id, path: name },
					untitled: { contents, tabId: tab.id },
					workspaceId,
				};
	}
	if (input.kind === 'search-file') {
		const document = contents.textDocument(tab.id);
		const fileName = contents.searchEditor(tab.id)?.fileName;
		return document?.writable !== true || fileName === undefined
			? null
			: {
					document,
					resource: input.resource,
					searchFile: { contents, fileName, tabId: tab.id },
					workspaceId,
				};
	}
	const file = fileTabFile(input);
	if (file === null) return null;
	const document = contents.fileDocument(file.resource.key);
	return document?.writable === true ? { document, resource: file.resource, workspaceId } : null;
}
