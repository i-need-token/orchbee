import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { SourceControlNotifications } from '../../source-control';
import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import type { WorkbenchFileBarView } from './useWorkbenchFileBar';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';
import type { WorkbenchShowIn } from './useWorkbenchShowIn';

interface UseWorkbenchSourceControlNotificationsOptions {
	readonly notifications: Pick<WorkbenchNotificationQueue, 'notify'>;
	readonly openEditor: WorkbenchFileOverlayView['openEditor'];
	readonly showIn: WorkbenchShowIn;
	readonly showSourceControl: WorkbenchFileBarView['showSourceControl'];
}

/**
 * The window's notification cards with what Source Control's buttons on them show, in the Workspace
 * the card tells of.
 */
export function useWorkbenchSourceControlNotifications({
	notifications,
	openEditor,
	showIn,
	showSourceControl,
}: UseWorkbenchSourceControlNotificationsOptions): SourceControlNotifications {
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
