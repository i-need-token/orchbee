import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import {
	encodeFileContentEditor,
	keepFileOverlayOwnViews,
	takeFileOverlayTabs,
} from '../../file-overlay';
import type { FileRecordStorage } from '../../file-session';
import type { WorkbenchWorkspace } from '../../project-workspace';
import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import {
	fileContentLabel,
	findFileContent,
	UNCANCELLED,
	workspacePanels,
} from './workbench-file-content-places';

interface UseWorkbenchFileOverlayMigrationOptions {
	/** Whether the Workspaces are laid out in Areas, where their files are contents of Panels. */
	readonly areas: boolean;
	/** The machine that holds a Workspace's files, by its id. */
	readonly machineOf: (id: string) => string;
	/** Where a file that could not move says so. */
	readonly notifications: Pick<WorkbenchNotificationQueue, 'notify'>;
	readonly openFileContent: WorkbenchAuthority['openFileContent'];
	/** Where this device keeps each Workspace's file overlay. */
	readonly recordStorage: FileRecordStorage | undefined;
	readonly runtime: WorkbenchProjectWorkspaceRuntime;
	/** The window's Workspaces. */
	readonly workspaces: readonly WorkbenchWorkspace[];
}

/**
 * The first time a window lays a Workspace out in Areas, the tabs this device kept of the Workspace's
 * file overlay move, in their order, into the Workspace's floating window, which then shows the one
 * that was active, as picture-in-picture, as the overlay showed after a restart. A view no Panel can
 * show, as a search longer than a content holds, stays the overlay's own and comes back there. A file
 * open in the Workspace already stays where it is; an overlay whose first tab could not move stays
 * kept for a later run.
 */
export function useWorkbenchFileOverlayMigration({
	areas,
	machineOf,
	notifications,
	openFileContent,
	recordStorage,
	runtime,
	workspaces,
}: UseWorkbenchFileOverlayMigrationOptions): void {
	const intl = useOrchbeeIntl();
	// The Workspaces this window has moved the overlays of, once each.
	const moved = React.useRef(new Set<string>());
	const move = useMemoizedFn(async (workspace: WorkbenchWorkspace): Promise<void> => {
		// Views no Panel can show stay the overlay's own, as after a restart.
		keepFileOverlayOwnViews(recordStorage, workspace.id);
		const taken = takeFileOverlayTabs(recordStorage, workspace.id);
		if (taken === null || openFileContent === undefined) return;
		const workspaceMachine = machineOf(workspace.id);
		// The floating window, once its first file opened it.
		let area: string | null = null;
		// By the overlay's tab, the window's Tab that holds its file now.
		const tabIds = new Map<string, string>();
		for (const tab of taken.tabs.tabs) {
			const editor = encodeFileContentEditor(tab.input);
			if (editor === null) continue;
			const panels = workspacePanels(runtime, workspace);
			if (findFileContent(panels, workspaceMachine, tab.id) !== null) continue;
			const label = fileContentLabel(tab.input, intl);
			const result = await openFileContent(UNCANCELLED, {
				destination:
					area === null ? { kind: 'float' } : { kind: 'new-tab', terminalContextId: area },
				editor,
				label,
				machine: tab.machine ?? workspaceMachine,
				path: tab.input.kind === 'file' ? tab.input.resource.path : undefined,
				workspaceId: workspace.id,
			});
			if (result.kind !== 'completed' || result.value === undefined) {
				if (area === null) {
					taken.putBack();
					return;
				}
				if (result.kind !== 'cancelled') {
					void notifications.notify({
						message: intl.formatMessage(fileOverlayMessages.panelOpenFailed, { name: label }),
						severity: 'error',
					});
				}
				continue;
			}
			const { tabId, terminalContextId } = result.value;
			area ??= terminalContextId;
			tabIds.set(tab.id, tabId);
		}
		const shown = taken.tabs.activeId === null ? undefined : tabIds.get(taken.tabs.activeId);
		const context = area === null ? null : runtime.getTerminalContext(area);
		if (shown === undefined || context === null) return;
		if (context.panelWorkspaceStore.getActiveTabId() !== shown) context.tabModel.selectTab(shown);
	});
	React.useEffect(() => {
		if (!areas || openFileContent === undefined) return;
		for (const workspace of workspaces) {
			if (moved.current.has(workspace.id)) continue;
			moved.current.add(workspace.id);
			void move(workspace);
		}
	}, [areas, move, openFileContent, workspaces]);
}
