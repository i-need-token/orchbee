import {
	fileTabFile,
	fileTabId,
	isFileTextPreview,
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
	 * A new file's tab, a comparison with it on the right, or a new search editor's, which has no file to
	 * write until Save As chooses one, as VS Code's untitled editors, and whose place the saved file then
	 * takes.
	 */
	readonly untitled?: { readonly contents: FileTabContents; readonly tabId: string } | undefined;
	/** The machine the tab's files are on where that is not the Workspace's: see `FileTab`. */
	readonly machine?: string | undefined;
	/** The terminal whose files the tab shows, by its Presentation; absent for the Workspace's own. */
	readonly terminal?: string | undefined;
	/** The Workspace whose overlay shows the file. */
	readonly workspaceId: string;
}

/** A file whose preview holds no text, as an image's, whose Save As copies it, as VS Code's does. */
interface WorkbenchCopySaveTarget {
	readonly document: null;
	readonly resource: FileResource;
	readonly searchFile?: undefined;
	readonly untitled?: undefined;
	/** The machine the tab's files are on where that is not the Workspace's: see `FileTab`. */
	readonly machine?: string | undefined;
	/** The terminal whose files the tab shows, by its Presentation; absent for the Workspace's own. */
	readonly terminal?: string | undefined;
	/** The Workspace whose overlay shows the preview. */
	readonly workspaceId: string;
}

/** What Save As saves as another file: the text of one, or a copy of one. */
export type WorkbenchSaveAsSource = WorkbenchFileSaveTarget | WorkbenchCopySaveTarget;

/** The file that a tab shows in a preview without its text; null for a tab that shows anything else. */
export function copySaveTargetOf(
	contents: FileTabContents,
	tab: FileTab,
	workspaceId: string,
): WorkbenchCopySaveTarget | null {
	const editor = contents.editorOf(tab);
	if (tab.input.kind !== 'file' || editor === 'text-editor' || isFileTextPreview(editor))
		return null;
	const { resource } = tab.input;
	return { document: null, machine: tab.machine, resource, terminal: tab.terminal, workspaceId };
}

/**
 * The file a tab saves: its own, or the file or new file on the right of a diff, while a tab of the
 * Workspace holds its text in a document that can write it; a new file's tab saves its own text, and a
 * search editor's its search and results.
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
					machine: tab.machine,
					resource: { key: tab.id, path: name },
					terminal: tab.terminal,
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
					machine: tab.machine,
					resource: input.resource,
					searchFile: { contents, fileName, tabId: tab.id },
					terminal: tab.terminal,
					workspaceId,
				};
	}
	if (input.kind === 'change' && input.right.kind === 'untitled') {
		const document = contents.textDocument(tab.id);
		return document === null
			? null
			: {
					document,
					machine: tab.machine,
					resource: { key: fileTabId(input.right, undefined), path: input.right.name },
					terminal: tab.terminal,
					untitled: { contents, tabId: tab.id },
					workspaceId,
				};
	}
	const file = fileTabFile(input);
	if (file === null) return null;
	const { machine, terminal } = tab;
	const document = contents.fileDocument(file.resource.key, machine);
	return document?.writable === true
		? { document, machine, resource: file.resource, terminal, workspaceId }
		: null;
}

/**
 * The file on the left of a diff that Save writes with the one on its right, as VS Code's Save does
 * once the left one holds unsaved edits, unless the right one is a new file or the same file.
 */
export function leftFileSaveTargetOf(
	contents: FileTabContents,
	{ id, input, machine, terminal }: FileTab,
	workspaceId: string,
): WorkbenchFileSaveTarget | null {
	if (input.kind !== 'change' || input.left?.kind !== 'file') return null;
	const { resource } = input.left;
	if (input.right.kind === 'untitled' || fileTabFile(input)?.resource.key === resource.key) {
		return null;
	}
	const document = contents.leftDocument(id);
	const state = document?.getState();
	return document?.writable === true && state?.kind === 'text' && state.unsaved
		? { document, machine, resource, terminal, workspaceId }
		: null;
}
