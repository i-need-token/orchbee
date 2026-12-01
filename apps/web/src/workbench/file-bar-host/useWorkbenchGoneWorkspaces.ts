import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { WorkbenchWorkspace } from '../../project-workspace';
import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import type { WorkbenchUnsavedFile } from './listUnsavedFiles';
import { unsavedFileNames } from './unsavedFileNames';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';
import type { WorkbenchFileSaves } from './WorkbenchFileSaves';
import { WorkbenchGoneWorkspaces } from './WorkbenchGoneWorkspaces';

interface UseWorkbenchGoneWorkspacesOptions {
	/** Drops a gone Workspace's tabs, with their text and the file session it holds. */
	readonly drop: (workspaceId: string) => void;
	readonly notifications: Pick<WorkbenchNotificationQueue, 'notify'>;
	/** Saves a gone Workspace's files, and says on a card why one failed. */
	readonly saves: Pick<WorkbenchFileSaves, 'forget' | 'save'>;
	readonly subscribeTabs: WorkbenchFileOverlayView['subscribeTabs'];
	/** The window's unsaved files. */
	readonly unsavedFiles: () => readonly WorkbenchUnsavedFile[];
	readonly unsavedTabs: WorkbenchFileOverlayView['unsavedTabs'];
	/** The window's Workspaces. */
	readonly workspaces: readonly WorkbenchWorkspace[];
}

/**
 * Keeps the unsaved files of Workspaces that went before they were saved behind cards that offer Save
 * All and Discard, while the window's Workspaces and tabs change.
 */
export function useWorkbenchGoneWorkspaces({
	drop,
	notifications,
	saves,
	subscribeTabs,
	unsavedFiles,
	unsavedTabs,
	workspaces,
}: UseWorkbenchGoneWorkspacesOptions): WorkbenchGoneWorkspaces {
	const intl = useOrchbeeIntl();
	const describe = useMemoizedFn((workspace: string, files: readonly WorkbenchUnsavedFile[]) => ({
		buttons: [
			intl.formatMessage(
				files.length > 1
					? fileOverlayMessages.saveQuestionSaveAll
					: fileOverlayMessages.saveQuestionSave,
			),
			intl.formatMessage(fileOverlayMessages.unsavedDiscard),
		] as const,
		message: intl.formatMessage(fileOverlayMessages.unsavedGoneWorkspace, {
			count: files.length,
			names: unsavedFileNames(files, intl),
			workspace,
		}),
	}));
	const dropGone = useMemoizedFn((workspaceId: string) => {
		saves.forget(workspaceId);
		drop(workspaceId);
	});
	const [gone] = React.useState(
		() =>
			new WorkbenchGoneWorkspaces({
				describe,
				drop: dropGone,
				notify: (request) => notifications.notify(request),
				save: (target) => saves.save(target, {}),
				unsavedFiles,
				unsavedWorkspaces: () => [...new Set(unsavedTabs().map((each) => each.workspaceId))],
				went: (workspaceId) => saves.forget(workspaceId),
			}),
	);
	React.useEffect(() => {
		gone.follow(workspaces);
	}, [gone, workspaces]);
	React.useEffect(() => subscribeTabs(gone.tabsChanged), [gone, subscribeTabs]);
	React.useEffect(() => () => gone.dispose(), [gone]);
	return gone;
}
