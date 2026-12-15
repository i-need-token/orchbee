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
import type { WorkbenchFloatingAreaPlace } from '../../workbench-layout-storage';
import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import {
	fileContentLabel,
	findFileContent,
	UNCANCELLED,
	workspacePanels,
	type PanelPlace,
} from './workbench-file-content-places';

interface UseWorkbenchFileOverlayMigrationOptions {
	/** Whether the Workspaces are laid out in Areas, where their files are contents of Panels. */
	readonly areas: boolean;
	/** The machine that holds a Workspace's files, by its id. */
	readonly machineOf: (id: string) => string;
	/** Where a file that could not move says so. */
	readonly notifications: Pick<WorkbenchNotificationQueue, 'notify'>;
	readonly openFileContent: WorkbenchAuthority['openFileContent'];
	/** Gives a floating window that has no place on this device its first. */
	readonly placeFloatingArea: (place: WorkbenchFloatingAreaPlace) => void;
	/** Where this device keeps each Workspace's file overlay. */
	readonly recordStorage: FileRecordStorage | undefined;
	readonly runtime: WorkbenchProjectWorkspaceRuntime;
	/** The window's Workspaces. */
	readonly workspaces: readonly WorkbenchWorkspace[];
}

/**
 * The first time a window lays a Workspace out in Areas, the file overlay this device kept for it
 * becomes a floating window of the Workspace: its tabs, in their order, become the contents of the
 * window's one Panel, which shows the tab that was active. The window stands where the overlay did,
 * over the terminal area, and opens as picture-in-picture, as the overlay did after a restart. A view
 * no Panel can show, as a search longer than a content holds, stays the overlay's own and comes back
 * there. A file open in the Workspace already stays where it is; an overlay whose window could not
 * open stays kept for a later run.
 */
export function useWorkbenchFileOverlayMigration({
	areas,
	machineOf,
	notifications,
	openFileContent,
	placeFloatingArea,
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
		// The window's Panel, once its first file opened it.
		let place: PanelPlace | null = null;
		const contentIds = new Map<string, string>();
		for (const tab of taken.tabs.tabs) {
			const editor = encodeFileContentEditor(tab.input);
			if (editor === null) continue;
			const panels = workspacePanels(runtime, workspace);
			if (findFileContent(panels, workspaceMachine, tab.id) !== null) continue;
			const label = fileContentLabel(tab.input, intl);
			const result = await openFileContent(UNCANCELLED, {
				destination: place === null ? { kind: 'float' } : { kind: 'panel', ...place },
				editor,
				label,
				machine: tab.machine ?? workspaceMachine,
				path: tab.input.kind === 'file' ? tab.input.resource.path : undefined,
				workspaceId: workspace.id,
			});
			if (result.kind !== 'completed' || result.value === undefined) {
				if (place === null) {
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
			const { contentId, panelId, tabId, terminalContextId } = result.value;
			if (place === null) {
				place = { panelId, tabId, terminalContextId };
				placeFloatingArea({ height: 1, id: terminalContextId, left: 0, top: 0, width: 1 });
			}
			contentIds.set(tab.id, contentId);
		}
		const shown = taken.tabs.activeId === null ? undefined : contentIds.get(taken.tabs.activeId);
		if (place === null || shown === undefined) return;
		runtime.getTerminalContext(place.terminalContextId)?.panelWorkspaceStore.transition({
			contentId: shown,
			panelId: place.panelId,
			tabId: place.tabId,
			type: 'content-shown',
		});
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
