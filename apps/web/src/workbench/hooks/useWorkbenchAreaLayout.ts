import type { ActionInvocationSource, ActionResult } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ProductIconName } from '@orchbee/ui/components';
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
import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
} from '../types/workbench-action-menu';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import type { WorkbenchFocusRouting } from '../types/workbench-focus-routing';
import type { useWorkbenchActions } from './useWorkbenchActions';

/** A move of the whole floating window into the layout, as its button and its menu run it. */
export interface WorkbenchFloatingDockCommand {
	readonly icon: ProductIconName;
	readonly id: string;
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
	 * How the floating window's Tabs all move into the layout: into the Tab row the keys last acted on,
	 * and as an Area of their own, back where this window floated them from or on the right. A layout
	 * that takes them into its row either way has one, and without the Area commands there is none.
	 */
	readonly floatingDocks: (terminalContextId: string) => readonly WorkbenchFloatingDockCommand[];
	/** The docked Areas the window keeps out of view, which its layout tells as it lays them out. */
	readonly hiddenDockedAreas: WorkbenchHiddenDockedAreas;
	/**
	 * The row that maximizes a docked Area of Tabs, or restores it while it is maximized, for that
	 * Area's menu and for the menu of a Tab of its row; null while it is the Workspace's only docked
	 * Area of Tabs. A Tab's menu gives `before`, which shows that Tab before its Area grows.
	 */
	readonly maximizeRow: (
		terminalContextId: string,
		before?: () => void,
	) => WorkbenchActionMenuCommand | null;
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
	/** Runs what a Tab's menu row is for once that menu has closed and given the keys back. */
	readonly afterMenu: WorkbenchFocusRouting['afterMenu'];
	/** Gives the keys to what the Area that holds them shows. */
	readonly returnKeyboard: WorkbenchFocusRouting['returnKeyboard'];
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
	afterMenu,
	authority,
	floatedAreas,
	hiddenDockedAreas,
	invoke,
	invokeSelfReporting,
	maximizedAreas,
	projectWorkspaceRuntime,
	returnKeyboard,
	showsOneArea,
}: UseWorkbenchAreaLayoutOptions): WorkbenchAreaLayout {
	const intl = useOrchbeeIntl();
	const source: MenuSource = 'menu';
	const serves = authority.changeAreas !== undefined;
	const holderOf = (terminalContextId: string): WorkbenchWorkspace | undefined =>
		projectWorkspaceRuntime
			.getSnapshot()
			.workspaces.find((workspace) => workspaceHoldsArea(workspace, terminalContextId));
	const maximizeRow = useMemoizedFn(
		(terminalContextId: string, before?: () => void): WorkbenchActionMenuCommand | null => {
			const workspace = holderOf(terminalContextId);
			if (!serves || workspace === undefined) return null;
			const docked = listWorkspaceDockedContexts(workspace);
			if (docked.length < 2 || !docked.includes(terminalContextId)) return null;
			const maximized = maximizedAreas.of(workspace.id) === terminalContextId;
			return {
				icon: maximized ? 'screen-normal' : 'screen-full',
				id: 'maximize-area',
				kind: 'command',
				label: intl.formatMessage(
					maximized ? workbenchMessages.areasRestore : workbenchMessages.areasMaximize,
				),
				onSelect: () => {
					const toggle = () =>
						invoke(WORKBENCH_ACTION_IDS.toggleMaximizeArea, { terminalContextId }, source);
					if (maximized || before === undefined) return toggle();
					// A Tab's menu still gives the keys back as it closes, to the Tab it opened on. The Tab
					// comes in front after that, and what it shows then takes the keys, as it does when the
					// Tab is pressed: a page among them, which never takes them by itself.
					afterMenu(() => {
						before();
						void toggle().completion.then(() => returnKeyboard());
					});
					return undefined;
				},
			};
		},
	);
	const dockedMenu = useMemoizedFn(
		(terminalContextId: string): readonly WorkbenchActionMenuEntry[] => {
			const maximize = maximizeRow(terminalContextId);
			const workspace = holderOf(terminalContextId);
			if (maximize === null || workspace === undefined) return [];
			return [
				// In the order a Panel's menu has them: Maximize, the move out, then the red Close.
				maximize,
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
	const floatingDocks = useMemoizedFn(
		(terminalContextId: string): readonly WorkbenchFloatingDockCommand[] => {
			const workspace = holderOf(terminalContextId);
			if (!serves || workspace === undefined) return [];
			const { kind, place } = resolveWorkbenchFloatingDock(projectWorkspaceRuntime, workspace, {
				floatedAreas,
				showsOneArea: showsOneArea(),
			});
			const dock: WorkbenchFloatingDockCommand = {
				icon: 'panels',
				id: 'floating-frame-dock',
				label: intl.formatMessage(FLOATING_DOCK_LABELS[place]),
				run: (from) => invoke(WORKBENCH_ACTION_IDS.mergeFloatingArea, { terminalContextId }, from),
			};
			if (kind === 'join') return [dock];
			return [
				{
					icon: 'tabs',
					id: 'floating-frame-dock-tabs',
					label: intl.formatMessage(workbenchMessages.floatingWindowDockTabStrip),
					run: (from) =>
						invoke(
							WORKBENCH_ACTION_IDS.mergeArea,
							{
								targetTerminalContextId: projectWorkspaceRuntime.getCurrentDockedArea(workspace),
								terminalContextId,
							},
							from,
						),
				},
				dock,
			];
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
			floatingDocks,
			hiddenDockedAreas,
			maximizeRow,
			maximizedAreas,
			moveFileBar: serves ? moveFileBar : undefined,
			resizeSplit: serves ? resizeSplit : undefined,
			restoreMaximized,
			serves,
		}),
		[
			dockedMenu,
			floatingDocks,
			hiddenDockedAreas,
			maximizeRow,
			maximizedAreas,
			moveFileBar,
			resizeSplit,
			restoreMaximized,
			serves,
		],
	);
}
