import type { ActionInvocationSource } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import { WORKBENCH_ACTION_IDS } from '../actions/workbench-action-ids';
import { collectPanelLeaves } from '../components/workbench-panel-workspace/model/panel-workspace-state';
import { readWorkbenchMoveScene } from '../model/readWorkbenchMoveScene';
import type {
	WorkbenchContentMoveMenuTarget,
	WorkbenchTabMoveMenu,
	WorkbenchTabMoveMenuTarget,
} from '../model/WorkbenchMoveMenu';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchActionMenuEntry } from '../types/workbench-action-menu';
import type {
	WorkbenchAuthority,
	WorkbenchContentDestination,
	WorkbenchTabDestination,
} from '../types/workbench-authority';
import {
	buildWorkbenchMoveEntries,
	type WorkbenchMoveMessages,
} from '../utils/buildWorkbenchMoveEntries';
import type { useWorkbenchActions } from './useWorkbenchActions';

type WorkbenchMoveSource = Extract<ActionInvocationSource, 'context-menu' | 'menu'>;

/** The Move to lists of what this window moves by a menu, each read as its menu opens. */
export interface WorkbenchMoves {
	/** Closes the keyboard's menu of a Tab. */
	readonly closeTabMenu: () => void;
	/**
	 * A Panel's content's list, the same in its Panel's menus and in the keyboard's menu; a Panel alone
	 * in its Tab moves as that Tab does.
	 */
	readonly contentEntries: (
		content: WorkbenchContentMoveMenuTarget,
		source: WorkbenchMoveSource,
	) => readonly WorkbenchActionMenuEntry[];
	/** A Tab Group's list, for the whole group, which keeps its name and color. */
	readonly groupEntries: (
		terminalContextId: string,
		groupId: string,
		source: WorkbenchMoveSource,
	) => readonly WorkbenchActionMenuEntry[];
	/** A Tab's list, the same in its menu and in the keyboard's menu. */
	readonly tabEntries: (
		terminalContextId: string,
		tabId: string,
		source: WorkbenchMoveSource,
	) => readonly WorkbenchActionMenuEntry[];
	/** The Tab whose keyboard Move to menu is open in this window, beside it in its Tab row. */
	readonly tabMenuTarget: WorkbenchTabMoveMenuTarget | null;
}

interface UseWorkbenchMovesOptions {
	readonly authority: WorkbenchAuthority;
	readonly invoke: ReturnType<typeof useWorkbenchActions>['invoke'];
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly tabMenu: WorkbenchTabMoveMenu;
}

interface WholeTabMoves {
	readonly relocate: (destination: WorkbenchTabDestination) => void;
	readonly tabIds: readonly string[];
	readonly terminalContextId: string;
	readonly toTab: ((tabId: string) => void) | undefined;
}

/** A window's moves by menu, absent without the Area commands. */
export function useWorkbenchMoves({
	authority,
	invoke,
	projectWorkspaceRuntime,
	tabMenu,
}: UseWorkbenchMovesOptions): WorkbenchMoves | undefined {
	const intl = useOrchbeeIntl();
	const tabMenuTarget = React.useSyncExternalStore(
		tabMenu.subscribe,
		tabMenu.getSnapshot,
		tabMenu.getSnapshot,
	);
	const messages = React.useMemo<WorkbenchMoveMessages>(
		() => ({
			float: intl.formatMessage(workbenchMessages.contentMoveFloat),
			intoTab: intl.formatMessage(workbenchMessages.contentMoveIntoTab),
			layout: intl.formatMessage(workbenchMessages.contentMoveLayout),
			newTab: intl.formatMessage(workbenchMessages.contentMoveNewTab),
			side: (side) => intl.formatMessage(workbenchMessages.contentMoveSide, { side }),
			workspace: intl.formatMessage(workbenchMessages.contentMoveWorkspace),
		}),
		[intl],
	);
	const wholeTabEntries = ({
		relocate,
		tabIds,
		terminalContextId,
		toTab,
	}: WholeTabMoves): readonly WorkbenchActionMenuEntry[] => {
		const scene = readWorkbenchMoveScene(projectWorkspaceRuntime, terminalContextId);
		if (scene === null || tabIds.length === 0) return [];
		const moved = new Set(tabIds);
		const { beside, floating, tabs } = scene;
		// A docked Area's only Tabs would leave it empty beside their new one, and an empty layout takes
		// what comes from the floating window as it is.
		const makesArea = floating ? beside.title !== null : tabs.some((tab) => !moved.has(tab.tabId));
		return buildWorkbenchMoveEntries({
			messages,
			moved,
			moves: {
				toArea: (target) => relocate({ kind: 'area', terminalContextId: target }),
				toFloatingWindow: () => relocate({ kind: 'float' }),
				toNewArea: makesArea
					? (direction) =>
							relocate({
								direction,
								kind: 'new-area',
								target: { kind: 'tabs', terminalContextId: beside.terminalContextId },
							})
					: undefined,
				toNewTab: undefined,
				toTab,
			},
			scene,
		});
	};
	const panelsOf = (terminalContextId: string, tabId: string) => {
		const tab = projectWorkspaceRuntime
			.getTerminalContext(terminalContextId)
			?.panelWorkspaceStore.getSnapshot()
			.tabs.find((each) => each.tabId === tabId);
		return tab === undefined ? [] : collectPanelLeaves(tab.root);
	};
	const tabEntries = useMemoizedFn(
		(terminalContextId: string, tabId: string, source: WorkbenchMoveSource) => {
			const [panel, ...otherPanels] = panelsOf(terminalContextId, tabId);
			if (panel === undefined) return [];
			return wholeTabEntries({
				relocate: (destination) =>
					invoke(
						WORKBENCH_ACTION_IDS.relocateTab,
						{ destination, tabId, terminalContextId },
						source,
					),
				tabIds: [tabId],
				terminalContextId,
				// Only a whole Tab's move takes several Panels along.
				toTab:
					otherPanels.length > 0
						? undefined
						: (targetTabId) =>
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
								),
			});
		},
	);
	const groupEntries = useMemoizedFn(
		(terminalContextId: string, groupId: string, source: WorkbenchMoveSource) =>
			wholeTabEntries({
				relocate: (destination) =>
					invoke(
						WORKBENCH_ACTION_IDS.relocateTab,
						{ destination, groupId, terminalContextId },
						source,
					),
				tabIds: (
					projectWorkspaceRuntime.getTerminalContext(terminalContextId)?.tabModel.getSnapshot()
						.tabs ?? []
				)
					.filter((tab) => tab.group === groupId)
					.map(({ id }) => id),
				terminalContextId,
				toTab: undefined,
			}),
	);
	const contentEntries = useMemoizedFn(
		(content: WorkbenchContentMoveMenuTarget, source: WorkbenchMoveSource) => {
			const { tabId, terminalContextId } = content;
			if (panelsOf(terminalContextId, tabId).length < 2) {
				return tabEntries(terminalContextId, tabId, source);
			}
			const scene = readWorkbenchMoveScene(projectWorkspaceRuntime, terminalContextId);
			if (scene === null) return [];
			const move = (destination: WorkbenchContentDestination) =>
				invoke(WORKBENCH_ACTION_IDS.moveContent, { ...content, destination }, source);
			return buildWorkbenchMoveEntries({
				messages,
				moved: new Set([tabId]),
				moves: {
					toArea: (target) => move({ kind: 'new-tab', terminalContextId: target }),
					toFloatingWindow: () => move({ kind: 'float' }),
					toNewArea: undefined,
					toNewTab: () => move({ kind: 'new-tab' }),
					toTab: (target) => move({ direction: 'right', kind: 'split', tabId: target }),
				},
				scene,
			});
		},
	);
	const closeTabMenu = useMemoizedFn(() => tabMenu.close());
	return React.useMemo(
		() =>
			authority.changeAreas === undefined
				? undefined
				: { closeTabMenu, contentEntries, groupEntries, tabEntries, tabMenuTarget },
		[authority.changeAreas, closeTabMenu, contentEntries, groupEntries, tabEntries, tabMenuTarget],
	);
}
