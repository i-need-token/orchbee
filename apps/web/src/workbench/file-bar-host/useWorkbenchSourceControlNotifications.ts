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
	/** The machine a Workspace's tab of a terminal's files names: none for the Workspace's own. */
	readonly tabMachine: (workspaceId: string, terminal: string | null) => string | undefined;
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
	tabMachine,
}: UseWorkbenchSourceControlNotificationsOptions): SourceControlNotifications {
	const showChanges = useMemoizedFn((id: string) => showIn(id, showSourceControl));
	const showGitOutput: SourceControlNotifications['showGitOutput'] = useMemoizedFn(
		({ terminal, workspaceId: id }) => {
			const place = { machine: tabMachine(id, terminal), terminal: terminal ?? undefined };
			showIn(id, () => openEditor(id, { kind: 'git-output' }, false, place));
		},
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
