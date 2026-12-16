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
	neighborDockedAreas,
	placeDockedAreasAlike,
	readWorkbenchDockedLayout,
	type WorkbenchAreaPlace,
} from '../model/workbench-docked-layout';
import type { WorkbenchHiddenDockedAreas } from '../model/WorkbenchHiddenDockedAreas';
import type { WorkbenchMaximizedAreas } from '../model/WorkbenchMaximizedAreas';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchActionMenuEntry } from '../types/workbench-action-menu';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import type { useWorkbenchActions } from './useWorkbenchActions';

/** What a window does with the whole Areas of the Workspace it shows. */
export interface WorkbenchAreaLayout {
	/**
	 * A docked Area of Tabs' menu: Maximize or Restore, Float, Merge into each Area of Tabs beside it,
	 * and Close; empty while it is the Workspace's only docked Area of Tabs.
	 */
	readonly dockedMenu: (terminalContextId: string) => readonly WorkbenchActionMenuEntry[];
	/**
	 * A floating window's rows that move it: Put back in layout, then Merge into each docked Area of
	 * Tabs; empty without the Area commands.
	 */
	readonly floatingRows: (terminalContextId: string) => readonly WorkbenchActionMenuEntry[];
	/** The floating File Bar's window rows that move it: Put back in layout, at the side it left. */
	readonly floatingFileBarRows: () => readonly WorkbenchActionMenuEntry[];
	/** The docked Areas the window keeps out of view, which its layout tells as it lays them out. */
	readonly hiddenDockedAreas: WorkbenchHiddenDockedAreas;
	/** The docked Area each Workspace shows over its whole layout in this window. */
	readonly maximizedAreas: WorkbenchMaximizedAreas;
	/** Moves the File Bar to that side of the shown Workspace's layout; absent without the commands. */
	readonly moveFileBar: ((side: 'left' | 'right') => Promise<ActionResult<void>>) | undefined;
	/**
	 * Floats the File Bar of the Workspace the window shows, or puts it back at the side it left, telling
	 * a refusal or failure itself; absent where the Session cannot change Areas.
	 */
	readonly relocateFileBar:
		| ((destination: 'float' | 'layout', source: 'context-menu' | 'menu') => void)
		| undefined;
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
	readonly invoke: ReturnType<typeof useWorkbenchActions>['invoke'];
	/** Runs an Action whose caller tells its outcome, as the File Bar's own move Actions do. */
	readonly invokeSelfReporting: ReturnType<typeof useWorkbenchActions>['invokeSelfReporting'];
	readonly hiddenDockedAreas: WorkbenchHiddenDockedAreas;
	readonly maximizedAreas: WorkbenchMaximizedAreas;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
}

type MenuSource = Extract<ActionInvocationSource, 'menu'>;

/** The menus and moves of whole Areas in this window, all through the Area commands' Actions. */
export function useWorkbenchAreaLayout({
	authority,
	hiddenDockedAreas,
	invoke,
	invokeSelfReporting,
	maximizedAreas,
	projectWorkspaceRuntime,
}: UseWorkbenchAreaLayoutOptions): WorkbenchAreaLayout {
	const intl = useOrchbeeIntl();
	const source: MenuSource = 'menu';
	const serves = authority.changeAreas !== undefined;
	const holderOf = (terminalContextId: string): WorkbenchWorkspace | undefined =>
		projectWorkspaceRuntime
			.getSnapshot()
			.workspaces.find((workspace) => workspaceHoldsArea(workspace, terminalContextId));
	/** An Area of Tabs by the Tab it shows, as its Tab row does. */
	const shownTitle = (terminalContextId: string): string | null => {
		const tabs = projectWorkspaceRuntime
			.getTerminalContext(terminalContextId)
			?.tabModel.getSnapshot();
		const tab = tabs?.tabs.find(({ id }) => id === tabs.activeTabId) ?? tabs?.tabs[0];
		return tab === undefined ? null : tab.title;
	};
	const mergeLabel = (name: string, place: WorkbenchAreaPlace | undefined): string => {
		if (place === undefined) {
			return intl.formatMessage(workbenchMessages.floatingWindowMerge, { name });
		}
		const { cell, order } = place;
		return order === null
			? intl.formatMessage(workbenchMessages.floatingWindowMergePlaced, { cell, name })
			: intl.formatMessage(workbenchMessages.floatingWindowMergeOrdered, { cell, name, order });
	};
	/**
	 * A Merge into row for each docked Area of Tabs of `targets` that shows a Tab, by its name, and
	 * where it sits where another row has the same name.
	 */
	const mergeRows = (
		workspace: WorkbenchWorkspace,
		terminalContextId: string,
		targets: readonly string[],
	): WorkbenchActionMenuEntry[] => {
		const named = targets.flatMap((target) => {
			const name = shownTitle(target);
			return name === null ? [] : [{ name, terminalContextId: target }];
		});
		const places = placeDockedAreasAlike(readWorkbenchDockedLayout(workspace), named);
		return named.map(({ name, terminalContextId: target }) => ({
			icon: 'layout',
			id: `merge-area-${target}`,
			kind: 'command',
			label: mergeLabel(name, places.get(target)),
			onSelect: () =>
				invoke(
					WORKBENCH_ACTION_IDS.mergeArea,
					{ targetTerminalContextId: target, terminalContextId },
					source,
				),
		}));
	};
	const dockedMenu = useMemoizedFn(
		(terminalContextId: string): readonly WorkbenchActionMenuEntry[] => {
			const workspace = holderOf(terminalContextId);
			if (!serves || workspace === undefined) return [];
			const docked = listWorkspaceDockedContexts(workspace);
			if (docked.length < 2 || !docked.includes(terminalContextId)) return [];
			const maximized = maximizedAreas.of(workspace.id) === terminalContextId;
			const neighbors =
				workspace.layout === undefined
					? []
					: neighborDockedAreas(workspace.layout, terminalContextId);
			return [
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
					label: intl.formatMessage(workbenchMessages.areasFloat),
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
				...mergeRows(workspace, terminalContextId, neighbors),
				{ id: 'close-area-separator', kind: 'separator' },
				{
					icon: 'close',
					id: 'close-area',
					kind: 'command',
					label: intl.formatMessage(workbenchMessages.areasClose),
					onSelect: () => invoke(WORKBENCH_ACTION_IDS.closeArea, { terminalContextId }, source),
				},
			];
		},
	);
	const floatingRows = useMemoizedFn(
		(terminalContextId: string): readonly WorkbenchActionMenuEntry[] => {
			const workspace = holderOf(terminalContextId);
			if (!serves || workspace === undefined) return [];
			const docked = listWorkspaceDockedContexts(workspace);
			// A Workspace whose only docked Area has no Tab takes the window's Tabs there instead.
			const empty =
				docked.length === 1 && docked[0] !== undefined && shownTitle(docked[0]) === null;
			return [
				{
					icon: 'layout',
					id: 'put-back-floating-window',
					kind: 'command',
					label: intl.formatMessage(workbenchMessages.floatingWindowPutBack),
					onSelect: () =>
						empty
							? invoke(WORKBENCH_ACTION_IDS.mergeFloatingArea, { terminalContextId }, source)
							: invoke(
									WORKBENCH_ACTION_IDS.relocateArea,
									{
										area: { kind: 'tabs', terminalContextId },
										destination: { kind: 'layout' },
										workspaceId: workspace.id,
									},
									source,
								),
				},
				...(empty ? [] : mergeRows(workspace, terminalContextId, docked)),
			];
		},
	);
	const shownWorkspaceId = (): string | null => {
		const location = projectWorkspaceRuntime.getSnapshot().activeLocation;
		return location.kind === 'workspace' ? location.workspaceId : null;
	};
	const relocateFileBar = useMemoizedFn(
		(destination: 'float' | 'layout', invocationSource: 'context-menu' | 'menu'): void => {
			const workspaceId = shownWorkspaceId();
			if (workspaceId === null) return;
			invoke(
				WORKBENCH_ACTION_IDS.relocateArea,
				{ area: { kind: 'file-bar' }, destination: { kind: destination }, workspaceId },
				invocationSource,
			);
		},
	);
	const floatingFileBarRows = useMemoizedFn((): readonly WorkbenchActionMenuEntry[] => {
		if (!serves || shownWorkspaceId() === null) return [];
		return [
			{
				icon: 'layout',
				id: 'put-back-file-bar',
				kind: 'command',
				label: intl.formatMessage(workbenchMessages.floatingWindowPutBack),
				onSelect: () => relocateFileBar('layout', source),
			},
		];
	});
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
			floatingFileBarRows,
			floatingRows,
			hiddenDockedAreas,
			maximizedAreas,
			moveFileBar: serves ? moveFileBar : undefined,
			relocateFileBar: serves ? relocateFileBar : undefined,
			resizeSplit: serves ? resizeSplit : undefined,
			serves,
		}),
		[
			dockedMenu,
			floatingFileBarRows,
			floatingRows,
			hiddenDockedAreas,
			maximizedAreas,
			moveFileBar,
			relocateFileBar,
			resizeSplit,
			serves,
		],
	);
}
