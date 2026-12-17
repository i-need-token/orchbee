import type { ActionInvocationSource } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, workbenchMessages, workbenchTabMessages } from '@orchbee/i18n';
import * as React from 'react';

import { WORKBENCH_ACTION_IDS } from '../actions/workbench-action-ids';
import { collectPanelLeaves } from '../components/workbench-panel-workspace/model/panel-workspace-state';
import { readWorkbenchMoveScene } from '../model/readWorkbenchMoveScene';
import type { WorkbenchTabMoveMenu, WorkbenchTabMoveMenuTarget } from '../model/WorkbenchMoveMenu';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchActionMenuGroup } from '../types/workbench-action-menu';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import {
	buildWorkbenchTabMoveGroups,
	type WorkbenchTabMoveMessages,
} from '../utils/buildWorkbenchTabMoveGroups';
import { formatWorkbenchAreaPlace } from '../utils/formatWorkbenchAreaPlace';
import type { useWorkbenchActions } from './useWorkbenchActions';

type WorkbenchTabMoveSource = Extract<ActionInvocationSource, 'context-menu' | 'menu'>;

/** Where this window moves whole Tabs from, by their menus and the keyboard's Move to menu. */
export interface WorkbenchTabMoves {
	/** Closes the keyboard's menu. */
	readonly closeMenu: () => void;
	/** A Tab's Move to list, the same in its menu's submenu and in the keyboard's menu. */
	readonly groups: (
		terminalContextId: string,
		tabId: string,
		source: WorkbenchTabMoveSource,
	) => readonly WorkbenchActionMenuGroup[];
	/**
	 * A Tab Group's Move group to list: a Tab's places but Into Tab, for the whole group, which keeps
	 * its name and color, as the TUI's Move group to… lists them.
	 */
	readonly groupMoveGroups: (
		terminalContextId: string,
		groupId: string,
		source: WorkbenchTabMoveSource,
	) => readonly WorkbenchActionMenuGroup[];
	/** The Tab whose keyboard Move to menu is open in this window, beside it in its Tab row. */
	readonly menuTarget: WorkbenchTabMoveMenuTarget | null;
}

interface UseWorkbenchTabMovesOptions {
	readonly authority: WorkbenchAuthority;
	readonly invoke: ReturnType<typeof useWorkbenchActions>['invoke'];
	readonly menu: WorkbenchTabMoveMenu;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
}

/**
 * A window's Tab moves, absent without the Area commands: each Tab's Move to list, whose rows run the
 * Tab's move or, for a Tab of one Panel, that Panel's join to another Tab, and the keyboard's menu.
 */
export function useWorkbenchTabMoves({
	authority,
	invoke,
	menu,
	projectWorkspaceRuntime,
}: UseWorkbenchTabMovesOptions): WorkbenchTabMoves | undefined {
	const intl = useOrchbeeIntl();
	const menuTarget = React.useSyncExternalStore(menu.subscribe, menu.getSnapshot, menu.getSnapshot);
	const messages = React.useMemo<WorkbenchTabMoveMessages>(
		() => ({
			aloneInArea: intl.formatMessage(workbenchTabMessages.tabMoveAloneInArea),
			aloneInWindow: intl.formatMessage(workbenchTabMessages.tabMoveAloneInWindow),
			area: intl.formatMessage(workbenchTabMessages.tabMoveArea),
			float: intl.formatMessage(workbenchTabMessages.tabMoveFloat),
			floatingWindow: intl.formatMessage(workbenchMessages.floatingWindowLabel),
			intoTab: intl.formatMessage(workbenchTabMessages.tabMoveIntoTab),
			layout: intl.formatMessage(workbenchMessages.contentMoveLayout),
			newAreaBelow: intl.formatMessage(workbenchTabMessages.tabMoveNewAreaBelow),
			newAreaRight: intl.formatMessage(workbenchTabMessages.tabMoveNewAreaRight),
			noOtherTab: intl.formatMessage(workbenchTabMessages.tabMoveNoOtherTab),
			place: (place) => formatWorkbenchAreaPlace(intl, place),
			workspace: intl.formatMessage(workbenchTabMessages.tabMoveWorkspace),
		}),
		[intl],
	);
	const groups = useMemoizedFn(
		(
			terminalContextId: string,
			tabId: string,
			source: WorkbenchTabMoveSource,
		): readonly WorkbenchActionMenuGroup[] => {
			const scene = readWorkbenchMoveScene(projectWorkspaceRuntime, terminalContextId);
			const tab = projectWorkspaceRuntime
				.getTerminalContext(terminalContextId)
				?.panelWorkspaceStore.getSnapshot()
				.tabs.find((each) => each.tabId === tabId);
			if (scene === null || tab === undefined) return [];
			const [panel, ...otherPanels] = collectPanelLeaves(tab.root);
			return buildWorkbenchTabMoveGroups({
				joinTab:
					panel === undefined || otherPanels.length > 0
						? undefined
						: (targetTabId) => {
								invoke(
									WORKBENCH_ACTION_IDS.movePanelToTab,
									{
										direction: 'right',
										panelId: panel.id,
										tabId,
										targetTabId,
										targetTerminalContextId: terminalContextId,
										terminalContextId,
									},
									source,
								);
							},
				messages,
				move: (destination) => {
					invoke(
						WORKBENCH_ACTION_IDS.relocateTab,
						{ destination, tabId, terminalContextId },
						source,
					);
				},
				scene,
				tabIds: [tabId],
			});
		},
	);
	const groupMoveGroups = useMemoizedFn(
		(
			terminalContextId: string,
			groupId: string,
			source: WorkbenchTabMoveSource,
		): readonly WorkbenchActionMenuGroup[] => {
			const scene = readWorkbenchMoveScene(projectWorkspaceRuntime, terminalContextId);
			const tabIds = (
				projectWorkspaceRuntime.getTerminalContext(terminalContextId)?.tabModel.getSnapshot()
					.tabs ?? []
			)
				.filter((tab) => tab.group === groupId)
				.map(({ id }) => id);
			if (scene === null || tabIds.length === 0) return [];
			return buildWorkbenchTabMoveGroups({
				joinTab: undefined,
				messages,
				move: (destination) => {
					invoke(
						WORKBENCH_ACTION_IDS.relocateTab,
						{ destination, groupId, terminalContextId },
						source,
					);
				},
				scene,
				tabIds,
			});
		},
	);
	const closeMenu = useMemoizedFn(() => menu.close());
	return React.useMemo(
		() =>
			authority.changeAreas === undefined
				? undefined
				: { closeMenu, groupMoveGroups, groups, menuTarget },
		[authority.changeAreas, closeMenu, groupMoveGroups, groups, menuTarget],
	);
}
