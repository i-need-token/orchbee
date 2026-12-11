import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { unsavedFileTabsWithin, type FileTabContentPort } from '../../file-overlay';
import type { SourceControlUnsavedFiles } from '../../source-control';
import type { WorkbenchFileOperations } from './WorkbenchFileOperations';

interface UseWorkbenchUnsavedFilesOptions {
	readonly fileOperations: WorkbenchFileOperations;
	/** Saves tabs of the Workspace that shows, as Save does. */
	readonly save: FileTabContentPort['save'];
	readonly workspaceId: string | null;
}

/** The files whose unsaved text a Workspace's tabs hold, which Source Control asks about. */
export function useWorkbenchUnsavedFiles({
	fileOperations,
	save,
	workspaceId,
}: UseWorkbenchUnsavedFilesOptions): SourceControlUnsavedFiles {
	const list = useMemoizedFn((({ machine, workspaceId: id }, folder, rules) =>
		fileOperations.tabs.unsaved(
			id,
			machine,
			[folder],
			rules,
		)) satisfies SourceControlUnsavedFiles['list']);
	const saveFiles = useMemoizedFn((async ({ machine, workspaceId: id }, paths, rules) => {
		// Only the Workspace that shows has content to save; another keeps its text unsaved.
		if (id !== workspaceId) return;
		await save(unsavedFileTabsWithin(fileOperations.tabsOn(id, machine), paths, rules));
	}) satisfies SourceControlUnsavedFiles['save']);
	return React.useMemo(() => ({ list, save: saveFiles }), [list, saveFiles]);
}
