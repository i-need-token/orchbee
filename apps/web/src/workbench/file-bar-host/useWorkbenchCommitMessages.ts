import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { FileSessionRegistry, FileWorkspaceSession } from '../../file-session';
import type { SourceControlCommitMessages } from '../../source-control';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';
import { WorkbenchCommitMessages } from './WorkbenchCommitMessages';

interface UseWorkbenchCommitMessagesOptions {
	readonly fileOverlay: Pick<WorkbenchFileOverlayView, 'openCommitMessage' | 'workspaceTabs'>;
	/** The session the window shows Git of; null while it shows none. */
	readonly session: FileWorkspaceSession | null;
	readonly sessions: FileSessionRegistry | null;
}

/** The window's commit messages, whose prompts it follows of the session it shows. */
export function useWorkbenchCommitMessages({
	fileOverlay: { openCommitMessage, workspaceTabs },
	session,
	sessions,
}: UseWorkbenchCommitMessagesOptions): SourceControlCommitMessages {
	const storeOf = useMemoizedFn((workspaceId: string) => workspaceTabs(workspaceId).store);
	const commitMessages = React.useMemo(
		() => new WorkbenchCommitMessages({ open: openCommitMessage, sessions, storeOf }),
		[openCommitMessage, sessions, storeOf],
	);
	React.useEffect(
		() => (session === null ? undefined : commitMessages.follow(session)),
		[commitMessages, session],
	);
	return commitMessages;
}
