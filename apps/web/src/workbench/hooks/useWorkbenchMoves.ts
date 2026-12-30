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
import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
} from '../types/workbench-action-menu';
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

type WorkbenchMenuSource = Extract<ActionInvocationSource, 'context-menu' | 'menu'>;

/**
 * The moves of a Tab, a Tab Group and a Panel's content that this window's menus offer, each read as
 * its menu opens. A menu the pointer opens has one row, to the floating window or out of it, as a drag
 * makes every other move; the keyboard's Move to menus list them all.
 */
export interface WorkbenchMoves {
	/** Closes the keyboard's menu of a Tab. */
	readonly closeTabMenu: () => void;
	/** A Panel's content's list; a Panel alone in its Tab moves as that Tab does. */
	readonly contentEntries: (
		content: WorkbenchContentMoveMenuTarget,
	) => readonly WorkbenchActionMenuEntry[];
	readonly contentFloatRow: (
		content: WorkbenchContentMoveMenuTarget,
		source: WorkbenchMenuSource,
	) => WorkbenchActionMenuCommand | null;
	/** For the whole group, which keeps its name and color. */
	readonly groupFloatRow: (
		terminalContextId: string,
		groupId: string,
	) => WorkbenchActionMenuCommand | null;
	readonly tabEntries: (
		terminalContextId: string,
		tabId: string,
	) => readonly WorkbenchActionMenuEntry[];
	readonly tabFloatRow: (
		terminalContextId: string,
		tabId: string,
	) => WorkbenchActionMenuCommand | null;
	/**
	 * What `tabFloatRow` does with a Tab of the floating window, for a button of that window; null for
	 * a docked Tab.
	 */
	readonly tabOutOfWindow: (
		terminalContextId: string,
		tabId: string,
	) => { readonly label: string; readonly run: () => void } | null;
	/** The Tab whose keyboard Move to menu is open in this window, beside it in its Tab row. */
	readonly tabMenuTarget: WorkbenchTabMoveMenuTarget | null;
}

interface UseWorkbenchMovesOptions {
	readonly authority: WorkbenchAuthority;
	readonly invoke: ReturnType<typeof useWorkbenchActions>['invoke'];
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly tabMenu: WorkbenchTabMoveMenu;
}

/** A window's moves by menu, absent without the Area commands. */
export function useWorkbenchMoves({
	authority,
	invoke,
	projectWorkspaceRuntime,
	tabMenu,
}: UseWorkbenchMovesOptions): WorkbenchMoves | undefined {
	const intl = useOrchbeeIntl();
	// A menu reads where things can move as it opens, with the icons Workspaces show then.
	const readScene = (terminalContextId: string) =>
		readWorkbenchMoveScene(
			projectWorkspaceRuntime,
			terminalContextId,
			authority.navigationIcons?.getSnapshot() ?? null,
		);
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
	/** The row that moves something of this Area to the floating window, or out of it to the layout. */
	const floatRow = (
		terminalContextId: string,
		move: (
			destination:
				| { readonly kind: 'float' }
				| { readonly kind: 'layout'; readonly terminalContextId: string },
		) => void,
	): WorkbenchActionMenuCommand | null => {
		const scene = readScene(terminalContextId);
		if (scene === null) return null;
		const { beside, floating } = scene;
		return {
			icon: floating ? 'layout' : 'open-in-window',
			id: 'move-float',
			kind: 'command',
			label: intl.formatMessage(
				floating
					? workbenchMessages.floatingWindowMoveOut
					: workbenchMessages.floatingWindowMoveInto,
			),
			onSelect: () =>
				move(
					floating
						? { kind: 'layout', terminalContextId: beside.terminalContextId }
						: { kind: 'float' },
				),
		};
	};
	const panelsOf = (terminalContextId: string, tabId: string) => {
		const tab = projectWorkspaceRuntime
			.getTerminalContext(terminalContextId)
			?.panelWorkspaceStore.getSnapshot()
			.tabs.find((each) => each.tabId === tabId);
		return tab === undefined ? [] : collectPanelLeaves(tab.root);
	};
	const tabEntries = useMemoizedFn((terminalContextId: string, tabId: string) => {
		const [panel, ...otherPanels] = panelsOf(terminalContextId, tabId);
		const scene = readScene(terminalContextId);
		if (panel === undefined || scene === null) return [];
		const { beside, floating, tabs } = scene;
		const relocate = (destination: WorkbenchTabDestination) =>
			invoke(WORKBENCH_ACTION_IDS.relocateTab, { destination, tabId, terminalContextId }, 'menu');
		// A docked Area's only Tab would leave it empty beside its new one, and an empty layout takes
		// what comes from the floating window as it is.
		const makesArea = floating ? beside.title !== null : tabs.length > 1;
		return buildWorkbenchMoveEntries({
			messages,
			moved: tabId,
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
									'menu',
								),
			},
			scene,
		});
	});
	const relocateRow = (
		terminalContextId: string,
		moved: { readonly groupId: string } | { readonly tabId: string },
		source: WorkbenchMenuSource,
	) =>
		floatRow(terminalContextId, (to) => {
			const destination: WorkbenchTabDestination =
				to.kind === 'float' ? to : { ...to, kind: 'area' };
			invoke(
				WORKBENCH_ACTION_IDS.relocateTab,
				{ destination, terminalContextId, ...moved },
				source,
			);
		});
	const tabFloatRow = useMemoizedFn((terminalContextId: string, tabId: string) =>
		relocateRow(terminalContextId, { tabId }, 'context-menu'),
	);
	const tabOutOfWindow = useMemoizedFn((terminalContextId: string, tabId: string) => {
		if (readScene(terminalContextId)?.floating !== true) return null;
		return {
			label: intl.formatMessage(workbenchMessages.floatingWindowMoveOut),
			run: () => {
				// The docked Area the keys last acted on may be another by the press.
				const beside = readScene(terminalContextId)?.beside;
				if (beside === undefined) return;
				invoke(
					WORKBENCH_ACTION_IDS.relocateTab,
					{
						destination: { kind: 'area', terminalContextId: beside.terminalContextId },
						tabId,
						terminalContextId,
					},
					'button',
				);
			},
		};
	});
	const groupFloatRow = useMemoizedFn((terminalContextId: string, groupId: string) =>
		relocateRow(terminalContextId, { groupId }, 'context-menu'),
	);
	const contentFloatRow = useMemoizedFn(
		(content: WorkbenchContentMoveMenuTarget, source: WorkbenchMenuSource) => {
			const { tabId, terminalContextId } = content;
			if (panelsOf(terminalContextId, tabId).length < 2) {
				return relocateRow(terminalContextId, { tabId }, source);
			}
			return floatRow(terminalContextId, (to) => {
				const destination: WorkbenchContentDestination =
					to.kind === 'float' ? to : { ...to, kind: 'new-tab' };
				invoke(WORKBENCH_ACTION_IDS.moveContent, { ...content, destination }, source);
			});
		},
	);
	const contentEntries = useMemoizedFn((content: WorkbenchContentMoveMenuTarget) => {
		const { tabId, terminalContextId } = content;
		if (panelsOf(terminalContextId, tabId).length < 2) {
			return tabEntries(terminalContextId, tabId);
		}
		const scene = readScene(terminalContextId);
		if (scene === null) return [];
		const move = (destination: WorkbenchContentDestination) =>
			invoke(WORKBENCH_ACTION_IDS.moveContent, { ...content, destination }, 'menu');
		return buildWorkbenchMoveEntries({
			messages,
			moved: tabId,
			moves: {
				toArea: (target) => move({ kind: 'new-tab', terminalContextId: target }),
				toFloatingWindow: () => move({ kind: 'float' }),
				toNewArea: undefined,
				toNewTab: () => move({ kind: 'new-tab' }),
				toTab: (target) => move({ direction: 'right', kind: 'split', tabId: target }),
			},
			scene,
		});
	});
	const closeTabMenu = useMemoizedFn(() => tabMenu.close());
	return React.useMemo(
		() =>
			authority.changeAreas === undefined
				? undefined
				: {
						closeTabMenu,
						contentEntries,
						contentFloatRow,
						groupFloatRow,
						tabEntries,
						tabFloatRow,
						tabOutOfWindow,
						tabMenuTarget,
					},
		[
			authority.changeAreas,
			closeTabMenu,
			contentEntries,
			contentFloatRow,
			groupFloatRow,
			tabEntries,
			tabFloatRow,
			tabOutOfWindow,
			tabMenuTarget,
		],
	);
}
