import type { ProductIconName } from '@orchbee/ui/components';

import type { WorkbenchMoveScene } from '../model/readWorkbenchMoveScene';
import type { WorkbenchAreaSide } from '../model/workbench-area-drag';
import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
} from '../types/workbench-action-menu';
import { navigationIconMark } from './navigation-icon-mark';
import { WORKBENCH_AREA_SIDE_ICONS, WORKBENCH_AREA_SIDES } from './workbench-area-sides';

/** The words of a Move to list. */
export interface WorkbenchMoveMessages {
	readonly float: string;
	readonly intoTab: string;
	readonly layout: string;
	readonly newTab: string;
	readonly side: (side: WorkbenchAreaSide) => string;
	readonly workspace: string;
}

/** What a Move to list's rows do; a move left out changes nothing or cannot be made, and has no row. */
interface WorkbenchMoves {
	/** Into an Area of Tabs of any Workspace. */
	readonly toArea: (terminalContextId: string) => void;
	readonly toFloatingWindow: () => void;
	/** Into a new Area on that side of the scene's `beside`. */
	readonly toNewArea: ((side: WorkbenchAreaSide) => void) | undefined;
	/** Into a new Tab of its own Area. */
	readonly toNewTab: (() => void) | undefined;
	/** Into another Tab of its own Area, right of all that Tab's Panels. */
	readonly toTab: ((tabId: string) => void) | undefined;
}

interface WorkbenchMoveEntriesOptions {
	readonly messages: WorkbenchMoveMessages;
	/** The Tab that moves, or the one that holds what moves. */
	readonly moved: string;
	readonly moves: WorkbenchMoves;
	readonly scene: WorkbenchMoveScene;
}

/**
 * The keyboard's Move to list, for a Tab and a Panel's content alike. Each row says where, and
 * its detail only who is there: a side joins the docked Area of Tabs that stands there, named by the
 * Tab it shows, and makes a new one where none stands, so four rows reach what a list of Areas would.
 * From the floating window the layout itself comes first. Into Tab and Other Workspace are menus of
 * their own, however many Tabs and Workspaces there are.
 */
export function buildWorkbenchMoveEntries({
	messages,
	moved,
	moves,
	scene,
}: WorkbenchMoveEntriesOptions): readonly WorkbenchActionMenuEntry[] {
	const command = (
		id: string,
		icon: ProductIconName,
		label: string,
		onSelect: () => void,
		detail?: string | null,
	): WorkbenchActionMenuCommand => ({
		detail: detail ?? undefined,
		icon,
		id,
		kind: 'command',
		label,
		onSelect,
	});
	const { beside, floating, neighbors, workspaces } = scene;
	const { toArea, toFloatingWindow, toNewArea, toNewTab, toTab } = moves;
	const otherTabs = scene.tabs.filter((tab) => tab.tabId !== moved);
	const places: readonly WorkbenchActionMenuEntry[] = [
		...(toNewTab === undefined ? [] : [command('new-tab', 'add', messages.newTab, toNewTab)]),
		...(floating
			? [
					command(
						'layout',
						'layout',
						messages.layout,
						() => toArea(beside.terminalContextId),
						beside.title,
					),
				]
			: []),
		...WORKBENCH_AREA_SIDES.flatMap((side) => {
			const neighbor = neighbors.find((each) => each.side === side);
			const row = (onSelect: () => void) =>
				command(
					`side-${side}`,
					WORKBENCH_AREA_SIDE_ICONS[side],
					messages.side(side),
					onSelect,
					neighbor?.title,
				);
			if (neighbor !== undefined) return [row(() => toArea(neighbor.terminalContextId))];
			return toNewArea === undefined ? [] : [row(() => toNewArea(side))];
		}),
		...(floating ? [] : [command('float', 'open-in-window', messages.float, toFloatingWindow)]),
	];
	const menus: readonly WorkbenchActionMenuEntry[] = [
		...(toTab === undefined || otherTabs.length === 0
			? []
			: [
					{
						entries: () =>
							otherTabs.map(({ tabId, title }) =>
								command(`tab-${tabId}`, 'tabs', title, () => toTab(tabId)),
							),
						icon: 'tabs',
						id: 'into-tab',
						kind: 'menu',
						label: messages.intoTab,
					} as const,
				]),
		...(workspaces.length === 0
			? []
			: [
					{
						entries: () =>
							workspaces.map(({ icon, name, project, terminalContextId }) => ({
								...command(
									`workspace-${terminalContextId}`,
									'folder',
									name,
									() => toArea(terminalContextId),
									project,
								),
								// A Workspace leads with the icon the Sidebar shows for it.
								leadingMark: navigationIconMark(icon),
							})),
						icon: 'folder',
						id: 'other-workspace',
						kind: 'menu',
						label: messages.workspace,
					} as const,
				]),
	];
	return menus.length === 0
		? places
		: [...places, { id: 'move-menus', kind: 'separator' }, ...menus];
}
