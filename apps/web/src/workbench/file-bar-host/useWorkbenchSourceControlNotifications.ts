import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { SourceControlNotifications } from '../../source-control';
import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import type { WorkbenchView } from '../hooks/useWorkbench';
import type { WorkbenchFileBarView } from './useWorkbenchFileBar';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';

interface UseWorkbenchSourceControlNotificationsOptions {
	readonly activateWorkspace: WorkbenchView['activateWorkspace'];
	readonly notifications: Pick<WorkbenchNotificationQueue, 'notify'>;
	readonly openEditor: WorkbenchFileOverlayView['openEditor'];
	readonly showSourceControl: WorkbenchFileBarView['showSourceControl'];
	/** The shown Workspace; null while none shows. */
	readonly workspaceId: string | null;
}

/**
 * The window's notification cards with what Source Control's buttons on them show. A card outlasts
 * the Workspace it tells of showing, so that Workspace shows first.
 */
export function useWorkbenchSourceControlNotifications({
	activateWorkspace,
	notifications,
	openEditor,
	showSourceControl,
	workspaceId,
}: UseWorkbenchSourceControlNotificationsOptions): SourceControlNotifications {
	const waiting = React.useRef<{ readonly show: () => void; readonly workspaceId: string } | null>(
		null,
	);
	const showIn = useMemoizedFn((id: string, show: () => void): void => {
		if (id === workspaceId) {
			show();
			return;
		}
		waiting.current = { show, workspaceId: id };
		activateWorkspace(id, 'other');
	});
	React.useEffect(() => {
		const { current } = waiting;
		waiting.current = null;
		if (current?.workspaceId === workspaceId) current.show();
	}, [workspaceId]);
	const showChanges = useMemoizedFn((id: string) => showIn(id, showSourceControl));
	const showGitOutput = useMemoizedFn((id: string) =>
		showIn(id, () => openEditor(id, { kind: 'git-output' })),
	);
	return React.useMemo(
		() => ({
			notify: (options) => notifications.notify(options),
			showChanges,
			showGitOutput,
		}),
		[notifications, showChanges, showGitOutput],
	);
}
