import * as React from 'react';

import {
	codeEditorFindHistory,
	forgetCodeEditorFindHistory,
	readCodeEditorFindHistory,
	writeCodeEditorFindHistory,
} from '../../code-editor';
import type { FileRecordStorage } from '../../file-session';

interface UseWorkbenchFindHistoryOptions {
	/** Where this device keeps what the find widgets held; undefined for nowhere. */
	readonly storage: FileRecordStorage | undefined;
	/** The Workspace the window shows. */
	readonly workspaceId: string | null;
	readonly workspaceIds: ReadonlySet<string>;
}

/**
 * The find widgets of the window's file editors offer what they held before in the Workspace it
 * shows, as VS Code's do in its workspace, and what this device keeps of it goes with the Workspace.
 */
export function useWorkbenchFindHistory({
	storage,
	workspaceId,
	workspaceIds,
}: UseWorkbenchFindHistoryOptions): void {
	React.useEffect(() => {
		if (workspaceId === null) return undefined;
		return codeEditorFindHistory.follow({
			read: () => readCodeEditorFindHistory(storage, workspaceId),
			write: (texts) => writeCodeEditorFindHistory(storage, workspaceId, texts),
		});
	}, [storage, workspaceId]);
	const listedReference = React.useRef({ ids: workspaceIds, storage });
	React.useEffect(() => {
		const listed = listedReference.current;
		listedReference.current = { ids: workspaceIds, storage };
		if (listed.storage !== storage) return;
		const gone = [...listed.ids].filter((id) => !workspaceIds.has(id));
		forgetCodeEditorFindHistory(storage, gone);
	}, [storage, workspaceIds]);
}
