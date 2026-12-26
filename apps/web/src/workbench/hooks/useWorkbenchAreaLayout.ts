import type { ActionInvocationSource, ActionResult } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import {
	listWorkspaceDockedContexts,
	workspaceHoldsArea,
	type WorkbenchWorkspace,
} from '../../project-workspace';
import { WORKBENCH_ACTION_IDS } from '../actions/workbench-action-ids';
import {
	resolveWorkbenchFloatingDock,
	type WorkbenchFloatedAreas,
} from '../model/resolveWorkbenchFloatingDock';
import type { WorkbenchHiddenDockedAreas } from '../model/WorkbenchHiddenDockedAreas';
import type { WorkbenchMaximizedAreas } from '../model/WorkbenchMaximizedAreas';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchActionMenuEntry } from '../types/workbench-action-menu';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import type { useWorkbenchActions } from './useWorkbenchActions';

/** The floating window's move into the layout, as its button and its menu run it. */
export interface WorkbenchFloatingDockCommand {
	readonly label: string;
	readonly run: (source: Extract<ActionInvocationSource, 'button' | 'menu'>) => void;
}

/** What a window does with the whole Areas of the Workspace it shows. */
export interface WorkbenchAreaLayout {
	/**
	 * A docked Area of Tabs' menu: its move to the floating window with all its Tabs, Maximize or
	 * Restore, and Close; empty while it is the Workspace's only docked Area of Tabs.
	 */
	readonly dockedMenu: (terminalContextId: string) => readonly WorkbenchActionMenuEntry[];
	/**
	 * How the floating window's Tabs all move into the layout, back where this window floated them
	 * from or on its right, with the words for it;
	 * null without the Area commands.
	 */
	readonly floatingDock: (terminalContextId: string) => WorkbenchFloatingDockCommand | null;
	/** The docked Areas the window keeps out of view, which its layout tells as it lays them out. */
	readonly hiddenDockedAreas: WorkbenchHiddenDockedAreas;
	/** The docked Area each Workspace shows over its whole layout in this window. */
	readonly maximizedAreas: WorkbenchMaximizedAreas;
	/** Shows the whole layout again, from the Restore button of the maximized Area's Tab row. */
	readonly restoreMaximized: (terminalContextId: string) => void;
	/** Moves the File Bar to that side of the shown Workspace's layout; absent without the commands. */
	readonly moveFileBar: ((side: 'left' | 'right') => Promise<ActionResult<void>>) | undefined;
	/** Whether the authority moves whole Areas, which their menus and dividers need. */
	readonly serves: boolean;
	/**
	 * Sends a divider's new share for the first of its two parts and answers whether the layout took
	 * it; absent without the commands.
	 */
	readonly resizeSplit:
		| ((splitId: string, previousRatio: number, ratio: number) => Promise<boolean>)
		| undefined;
}

interface UseWorkbenchAreaLayoutOptions {
	readonly authority: WorkbenchAuthority;
	/** Where the docked Areas this window floated whole stood. */
	readonly floatedAreas: WorkbenchFloatedAreas;
	readonly invoke: ReturnType<typeof useWorkbenchActions>['invoke'];
	/** Runs an Action whose caller tells its outcome, as the File Bar's own move Actions do. */
	readonly invokeSelfReporting: ReturnType<typeof useWorkbenchActions>['invokeSelfReporting'];
	readonly hiddenDockedAreas: WorkbenchHiddenDockedAreas;
	readonly maximizedAreas: WorkbenchMaximizedAreas;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	/** Whether this window shows a layout's first Area of Tabs alone, as the mobile layout does. */
	readonly showsOneArea: () => boolean;
}

const FLOATING_DOCK_LABELS = {
	back: workbenchMessages.floatingWindowDockBack,
	layout: workbenchMessages.floatingWindowDockLayout,
	right: workbenchMessages.floatingWindowDockRight,
} as const;

type MenuSource = Extract<ActionInvocationSource, 'menu'>;

/** The menus and moves of whole Areas in this window, all through the Area commands' Actions. */
export function useWorkbenchAreaLayout({
	authority,
	floatedAreas,
	hiddenDockedAreas,
	invoke,
	invokeSelfReporting,
	maximizedAreas,
	projectWorkspaceRuntime,
	showsOneArea,
}: UseWorkbenchAreaLayoutOptions): WorkbenchAreaLayout {
	const intl = useOrchbeeIntl();
	const source: MenuSource = 'menu';
	const serves = authority.changeAreas !== undefined;
	const holderOf = (terminalContextId: string): WorkbenchWorkspace | undefined =>
		projectWorkspaceRuntime
			.getSnapshot()
			.workspaces.find((workspace) => workspaceHoldsArea(workspace, terminalContextId));
	const dockedMenu = useMemoizedFn(
		(terminalContextId: string): readonly WorkbenchActionMenuEntry[] => {
			const workspace = holderOf(terminalContextId);
			if (!serves || workspace === undefined) return [];
			const docked = listWorkspaceDockedContexts(workspace);
			if (docked.length < 2 || !docked.includes(terminalContextId)) return [];
			const maximized = maximizedAreas.of(workspace.id) === terminalContextId;
			return [
				// In the order a Panel's menu has them: Maximize, the move out, then the red Close.
				{
					icon: maximized ? 'screen-normal' : 'screen-full',
					id: 'maximize-area',
					kind: 'command',
					label: intl.formatMessage(
						maximized ? workbenchMessages.areasRestore : workbenchMessages.areasMaximize,
					),
					onSelect: () =>
						invoke(WORKBENCH_ACTION_IDS.toggleMaximizeArea, { terminalContextId }, source),
				},
				{
					icon: 'open-in-window',
					id: 'float-area',
					kind: 'command',
					label: intl.formatMessage(workbenchMessages.floatingWindowMoveInto),
					onSelect: () =>
						invoke(
							WORKBENCH_ACTION_IDS.relocateArea,
							{
								area: { kind: 'tabs', terminalContextId },
								destination: { kind: 'float' },
								workspaceId: workspace.id,
							},
							source,
						),
				},
				{ id: 'close-area-separator', kind: 'separator' },
				{
					destructive: true,
					icon: 'close',
					id: 'close-area',
					kind: 'command',
					label: intl.formatMessage(workbenchMessages.areasMenuClose),
					onSelect: () => invoke(WORKBENCH_ACTION_IDS.closeArea, { terminalContextId }, source),
				},
			];
		},
	);
	const restoreMaximized = useMemoizedFn((terminalContextId: string): void => {
		invoke(WORKBENCH_ACTION_IDS.toggleMaximizeArea, { terminalContextId }, 'button');
	});
	const floatingDock = useMemoizedFn(
		(terminalContextId: string): WorkbenchFloatingDockCommand | null => {
			const workspace = holderOf(terminalContextId);
			if (!serves || workspace === undefined) return null;
			const { place } = resolveWorkbenchFloatingDock(projectWorkspaceRuntime, workspace, {
				floatedAreas,
				showsOneArea: showsOneArea(),
			});
			return {
				label: intl.formatMessage(FLOATING_DOCK_LABELS[place]),
				run: (from) => invoke(WORKBENCH_ACTION_IDS.mergeFloatingArea, { terminalContextId }, from),
			};
		},
	);
	const shownWorkspaceId = (): string | null => {
		const location = projectWorkspaceRuntime.getSnapshot().activeLocation;
		return location.kind === 'workspace' ? location.workspaceId : null;
	};
	const moveFileBar = useMemoizedFn(async (side: 'left' | 'right'): Promise<ActionResult<void>> => {
		const workspaceId = shownWorkspaceId();
		if (workspaceId === null) return { code: 'area-unavailable', kind: 'blocked' };
		const result = await invokeSelfReporting(
			WORKBENCH_ACTION_IDS.relocateArea,
			{ area: { kind: 'file-bar' }, destination: { direction: side, kind: 'edge' }, workspaceId },
			'programmatic',
		).completion;
		return result.kind === 'completed' || result.kind === 'unchanged'
			? { kind: result.kind }
			: result;
	});
	const resizeSplit = useMemoizedFn(
		async (splitId: string, previousRatio: number, ratio: number): Promise<boolean> => {
			const workspaceId = shownWorkspaceId();
			if (workspaceId === null) return false;
			const result = await invoke(
				WORKBENCH_ACTION_IDS.resizeAreaSplit,
				{ previousRatio, ratio, splitId, workspaceId },
				'pointer',
			).completion;
			return result.kind === 'completed';
		},
	);
	return React.useMemo(
		() => ({
			dockedMenu,
			floatingDock,
			hiddenDockedAreas,
			maximizedAreas,
			moveFileBar: serves ? moveFileBar : undefined,
			resizeSplit: serves ? resizeSplit : undefined,
			restoreMaximized,
			serves,
		}),
		[
			dockedMenu,
			floatingDock,
			hiddenDockedAreas,
			maximizedAreas,
			moveFileBar,
			resizeSplit,
			restoreMaximized,
			serves,
		],
	);
}
