import type { ActionScope } from '@orchbee/actions';
import * as React from 'react';

import type { FileResource, FileSessionRegistry } from '../../file-session';
import { registerWorkbenchFileTabPathActions } from './registerWorkbenchFileTabPathActions';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';

interface UseWorkbenchFileTabPathsOptions {
	readonly actionScope: ActionScope;
	readonly fileOverlay: Pick<WorkbenchFileOverlayView, 'typedRuntime' | 'workspaceTabs'>;
	/** Shows the Explorer with a file selected. */
	readonly revealInExplorer: (resource: FileResource) => void;
	/** The Client's file sessions; null without a file backend. */
	readonly sessions: FileSessionRegistry | null;
	readonly workspaceId: string | null;
}

/** The commands on the path of a tab's file, for the shown Workspace's overlay. */
export function useWorkbenchFileTabPaths({
	actionScope,
	fileOverlay: { typedRuntime, workspaceTabs },
	revealInExplorer,
	sessions,
	workspaceId,
}: UseWorkbenchFileTabPathsOptions): void {
	React.useEffect(() => {
		if (sessions === null || workspaceId === null) return undefined;
		const { state } = workspaceTabs(workspaceId).store;
		const registrations = registerWorkbenchFileTabPathActions({
			clipboard: {
				lineBreak: navigator.platform.startsWith('Win') ? '\r\n' : '\n',
				writeText: (text) => navigator.clipboard.writeText(text),
			},
			revealInExplorer,
			scope: actionScope,
			sessions,
			tabs: () => state.getState().tabs,
			typedRuntime,
			workspaceId,
		});
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [actionScope, revealInExplorer, sessions, typedRuntime, workspaceId, workspaceTabs]);
}
