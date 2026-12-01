import * as React from 'react';

import {
	codeEditorFindHistory,
	forgetCodeEditorFindHistory,
	readCodeEditorFindHistory,
	writeCodeEditorFindHistory,
} from '../../code-editor';
import type { FileRecordStorage } from '../../file-session';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';

interface UseWorkbenchFindHistoryOptions {
	/** Says which Workspace the window shows, before the commit that shows it. */
	readonly projectWorkspaceRuntime: Pick<WorkbenchProjectWorkspaceRuntime, 'getSnapshot'>;
	/** Where this device keeps what the find widgets held; undefined for nowhere. */
	readonly storage: FileRecordStorage | undefined;
	readonly workspaceIds: ReadonlySet<string>;
}

/**
 * The find widgets of the window's file editors offer what they held before in the Workspace it
 * shows, with their options as they were left there, as VS Code's do in its workspace, and what this
 * device keeps of it goes with the Workspace.
 */
export function useWorkbenchFindHistory({
	projectWorkspaceRuntime,
	storage,
	workspaceIds,
}: UseWorkbenchFindHistoryOptions): void {
	React.useEffect(
		() =>
			codeEditorFindHistory.follow({
				read: (workspaceId) => readCodeEditorFindHistory(storage, workspaceId),
				workspaceId: () => {
					const { activeLocation } = projectWorkspaceRuntime.getSnapshot();
					return activeLocation.kind === 'workspace' ? activeLocation.workspaceId : null;
				},
				write: (workspaceId, record) => writeCodeEditorFindHistory(storage, workspaceId, record),
			}),
		[projectWorkspaceRuntime, storage],
	);
	const listedReference = React.useRef({ ids: workspaceIds, storage });
	React.useEffect(() => {
		const listed = listedReference.current;
		listedReference.current = { ids: workspaceIds, storage };
		if (listed.storage !== storage) return;
		const gone = [...listed.ids].filter((id) => !workspaceIds.has(id));
		forgetCodeEditorFindHistory(storage, gone);
	}, [storage, workspaceIds]);
}
