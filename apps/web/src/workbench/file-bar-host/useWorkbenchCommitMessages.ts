import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { SourceControlGitSessions } from '../../source-control';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';
import { WorkbenchCommitMessages } from './WorkbenchCommitMessages';

interface UseWorkbenchCommitMessagesOptions {
	readonly fileOverlay: Pick<WorkbenchFileOverlayView, 'openCommitMessage' | 'workspaceTabs'>;
	readonly gitSessions: SourceControlGitSessions;
}

/** Opens the commit messages Git's editor is asked to write in the sessions whose Git asks this window. */
export function useWorkbenchCommitMessages({
	fileOverlay: { openCommitMessage, workspaceTabs },
	gitSessions,
}: UseWorkbenchCommitMessagesOptions): void {
	const storeOf = useMemoizedFn((workspaceId: string) => workspaceTabs(workspaceId).store);
	React.useEffect(() => {
		const messages = new WorkbenchCommitMessages({ open: openCommitMessage, storeOf });
		return gitSessions.each((session) => messages.follow(session));
	}, [gitSessions, openCommitMessage, storeOf]);
}
