import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { fileTabsWithin, type FileTabContentPort } from '../../file-overlay';
import type { SourceControlUnsavedFiles } from '../../source-control';
import type { WorkbenchWorkspaceTabs } from './useWorkbenchFileOverlay';
import type { WorkbenchFileOperations } from './WorkbenchFileOperations';

interface UseWorkbenchUnsavedFilesOptions {
	readonly fileOperations: WorkbenchFileOperations;
	/** Saves tabs of the Workspace that shows, as Save does. */
	readonly save: FileTabContentPort['save'];
	readonly tabsOf: (workspaceId: string) => WorkbenchWorkspaceTabs;
	readonly workspaceId: string | null;
}

/** The files whose unsaved text a Workspace's tabs hold, which Source Control asks about. */
export function useWorkbenchUnsavedFiles({
	fileOperations,
	save,
	tabsOf,
	workspaceId,
}: UseWorkbenchUnsavedFilesOptions): SourceControlUnsavedFiles {
	const list = useMemoizedFn(((id, folder, rules) =>
		fileOperations.tabs.unsaved(id, [folder], rules)) satisfies SourceControlUnsavedFiles['list']);
	const saveFiles = useMemoizedFn((async (id, paths, rules) => {
		// Only the Workspace that shows has content to save; another keeps its text unsaved.
		if (id !== workspaceId) return;
		const { tabs } = tabsOf(id).store.state.getState().tabs;
		await save(fileTabsWithin(tabs, paths, rules).filter(({ unsaved }) => unsaved));
	}) satisfies SourceControlUnsavedFiles['save']);
	return React.useMemo(() => ({ list, save: saveFiles }), [list, saveFiles]);
}
