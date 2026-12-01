import type { IntlShape } from '@orchbee/i18n';

import { fileTabSaveName, type FileOverlayStore, type FileTabContents } from '../../file-overlay';
import { fileSaveTargetOf, type WorkbenchFileSaveTarget } from './file-save-targets';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';

/** A file with unsaved edits, as a question about it names it, and where its edits are saved. */
export interface WorkbenchUnsavedFile {
	/** Names the file among the window's. */
	readonly id: string;
	readonly name: string;
	readonly target: WorkbenchFileSaveTarget;
}

/**
 * The window's files with unsaved edits, Workspace by Workspace: a file's own tab and the diffs of it
 * name the one text they share once.
 */
export function listUnsavedFiles(
	unsavedTabs: WorkbenchFileOverlayView['unsavedTabs'],
	contentsOf: (workspaceId: string, store: FileOverlayStore) => FileTabContents | null,
	intl: IntlShape,
): readonly WorkbenchUnsavedFile[] {
	const files = new Map<WorkbenchFileSaveTarget['document'], WorkbenchUnsavedFile>();
	for (const { store, tab, workspaceId } of unsavedTabs()) {
		const contents = contentsOf(workspaceId, store);
		const target = contents === null ? null : fileSaveTargetOf(contents, tab, workspaceId);
		if (target === null || files.has(target.document)) continue;
		const id = `${workspaceId}:${tab.id}`;
		files.set(target.document, { id, name: fileTabSaveName(tab, intl), target });
	}
	return [...files.values()];
}
