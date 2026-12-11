import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { SourceControlGitSessions } from '../../source-control';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';
import { WorkbenchCommitMessages } from './WorkbenchCommitMessages';

interface UseWorkbenchCommitMessagesOptions {
	readonly fileOverlay: Pick<WorkbenchFileOverlayView, 'openEditor' | 'workspaceTabs'>;
	readonly gitSessions: SourceControlGitSessions;
	/** The machine a Workspace's tabs of the files on a machine name: none for the Workspace's own. */
	readonly tabMachine: (workspaceId: string, machine: string) => string | undefined;
}

/** Opens the commit messages Git's editor is asked to write in the sessions whose Git asks this window. */
export function useWorkbenchCommitMessages({
	fileOverlay: { openEditor, workspaceTabs },
	gitSessions,
	tabMachine,
}: UseWorkbenchCommitMessagesOptions): void {
	const storeOf = useMemoizedFn((workspaceId: string) => workspaceTabs(workspaceId).store);
	React.useEffect(() => {
		const messages = new WorkbenchCommitMessages({
			open: (workspaceId, input, place) => openEditor(workspaceId, input, false, place),
			storeOf,
			tabMachine,
		});
		return gitSessions.each((session) => messages.follow(session));
	}, [gitSessions, openEditor, storeOf, tabMachine]);
}
