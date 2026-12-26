import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import {
	TERMINAL_ACTION_IDS,
	terminalActionScopeId,
} from '../../../../../../../../../actions/terminal-action-contracts';
import { WORKBENCH_DESCENDANT_ACTION_DISCOVERY_INPUTS } from '../../../../../../../../../actions/workbench-descendant-action-discovery';
import type { WorkbenchActionMenuCommand } from '../../../../../../../../../types/workbench-action-menu';
import { formatWorkbenchActionMessage } from '../../../../../../../../../utils/formatWorkbenchActionMessage';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../../types/panel-workspace-view';

/** The header's two menus, which show the same rows: its `⋯` and its right-click menu. */
type PanelHeaderMenu = 'context' | 'dropdown';

interface PanelHeaderMenuEvents {
	readonly onOpenChange: (open: boolean) => void;
	readonly onOpenChangeComplete: (open: boolean) => void;
}

interface UsePanelTerminalFindOptions {
	/** Hears that the find opened, which then holds the keys the closing menu would take back. */
	readonly onOpened: () => void;
	/** The terminal the Panel shows; null while it shows none. */
	readonly presentationId: string | null;
	readonly view: WorkbenchPanelWorkspaceView;
}

interface PanelTerminalFind {
	/** The open and close-complete events of the header's menus; the row is discovered only between them. */
	readonly contextMenu: PanelHeaderMenuEvents;
	readonly dropdownMenu: PanelHeaderMenuEvents;
	/** Undefined while both menus are closed, and where the terminal offers no find. */
	readonly entry: WorkbenchActionMenuCommand | undefined;
}

/**
 * Find in terminal as a row of the Panel header's menus: the terminal's own Action, as its
 * right-click menu and its key run it, found by the scope of the terminal the Panel shows.
 */
export function usePanelTerminalFind({
	onOpened,
	presentationId,
	view,
}: UsePanelTerminalFindOptions): PanelTerminalFind {
	const intl = useOrchbeeIntl();
	const { actionRuntime: runtime, actionScope: scope, shortcutLabelForAction } = view;
	// Discovery reads the availability of every Action under the Workbench's scope, and every Panel
	// has a header, so only an open menu discovers or follows the runtime, as a terminal's own does.
	const [shownMenus, setShownMenus] = React.useState<readonly PanelHeaderMenu[]>([]);
	const menuShown = shownMenus.length > 0;
	const [runtimeRevision, incrementRuntimeRevision] = React.useReducer(
		(revision: number) => revision + 1,
		0,
	);
	React.useEffect(() => {
		if (!menuShown) return undefined;
		const subscription = runtime.subscribe(() => incrementRuntimeRevision());
		return () => subscription.dispose();
	}, [menuShown, runtime]);

	const showMenu = useMemoizedFn((menu: PanelHeaderMenu): void => {
		setShownMenus((shown) => (shown.includes(menu) ? shown : [...shown, menu]));
	});
	// The row stays until the close animation ends, so a closing menu keeps it.
	const hideMenu = useMemoizedFn((menu: PanelHeaderMenu): void => {
		setShownMenus((shown) => shown.filter((each) => each !== menu));
	});
	const menus = React.useMemo(() => {
		const eventsOf = (menu: PanelHeaderMenu): PanelHeaderMenuEvents => ({
			onOpenChange: (open) => {
				if (open) showMenu(menu);
			},
			onOpenChangeComplete: (open) => {
				if (!open) hideMenu(menu);
			},
		});
		return { contextMenu: eventsOf('context'), dropdownMenu: eventsOf('dropdown') };
	}, [hideMenu, showMenu]);

	const opened = useMemoizedFn(onOpened);
	const entry = React.useMemo<WorkbenchActionMenuCommand | undefined>(() => {
		void runtimeRevision;
		if (!menuShown || presentationId === null) return undefined;
		const terminalScope = terminalActionScopeId(presentationId);
		const found = runtime
			.discover(
				{ scope, source: 'menu' },
				{ includeDescendants: true, inputByActionId: WORKBENCH_DESCENDANT_ACTION_DISCOVERY_INPUTS },
			)
			.find(
				(result) =>
					result.descriptor.id === TERMINAL_ACTION_IDS.findOpen &&
					result.scope.id === terminalScope,
			);
		if (found?.kind !== 'ready') return undefined;
		const shortcut = shortcutLabelForAction(TERMINAL_ACTION_IDS.findOpen);
		return {
			disabled: found.availability.kind !== 'enabled',
			icon: 'search',
			id: `terminal-action:${TERMINAL_ACTION_IDS.findOpen}`,
			kind: 'command',
			label: formatWorkbenchActionMessage(intl, found.descriptor.title),
			onSelect: () => {
				const execution = runtime.executePrepared(found.invocation);
				if (execution.getSnapshot().result?.kind === 'completed') opened();
			},
			...(shortcut === undefined ? {} : { shortcut }),
		};
	}, [
		intl,
		menuShown,
		opened,
		presentationId,
		runtime,
		runtimeRevision,
		scope,
		shortcutLabelForAction,
	]);

	return { ...menus, entry };
}
