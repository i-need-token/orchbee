import { selectedFileTabs, type FileTab, type FileTabs } from '../../file-overlay';
import type { WorkbenchFileOverlayTabInput } from '../actions/workbench-action-ids';
import type { WorkbenchPanelFilePlace } from '../types/workbench-panel-file';

/** Where the files of a Workspace laid out in Areas stand. */
export interface FileTabAreas {
	/**
	 * The ids of a docked Area's Tabs now in its row's order, the overlay's own that the row holds among
	 * them.
	 */
	readonly dockedRow: (areaId: string) => readonly string[];
	/** The Area of Tabs in the Workspace's floating window now; null for none. */
	readonly floatingArea: () => string | null;
	/** The ids of that window's Tabs now in its row's order, the overlay's own among them. */
	readonly floatingRow: () => readonly string[];
	/** Where the Panels that show its files stand, by the files' tabs. */
	readonly places: () => ReadonlyMap<string, WorkbenchPanelFilePlace>;
}

/** A tab that an Action acts on, as the row that holds it has it. */
export interface FileTabTarget {
	/** Where the Panel that shows its file stands; null for a view of the overlay's own. */
	readonly place: WorkbenchPanelFilePlace | null;
	readonly preview: boolean;
	/** Whether it is pinned in its row, as a Panel's file is with the Tab that holds the Panel. */
	readonly sticky: boolean;
	readonly tab: FileTab;
}

/** The tabs of the shown Workspace that its Actions act on, read whenever one asks. */
export interface FileTabTargets {
	/** Every tab an Action that acts on several takes, the named one first. */
	readonly acted: (input: WorkbenchFileOverlayTabInput) => readonly FileTabTarget[];
	/** The tab an Action names, or the one the person works in without input; null for none. */
	readonly named: (input: WorkbenchFileOverlayTabInput) => FileTabTarget | null;
	/**
	 * The files in one row with that tab, in the row's order, or every file of the Workspace for a list
	 * that shows them all and while no tab is named.
	 */
	readonly row: (input: WorkbenchFileOverlayTabInput) => readonly FileTabTarget[];
}

const NO_PLACES: ReadonlyMap<string, WorkbenchPanelFilePlace> = new Map();

/**
 * The tab an Action names, or the active one without input; undefined once it closed, and where another
 * Workspace's overlay holds it.
 */
export function namedFileTab(
	{ activeId, tabs }: FileTabs,
	workspaceId: string,
	input: WorkbenchFileOverlayTabInput,
): FileTab | undefined {
	if (input !== undefined && input.workspaceId !== workspaceId) return undefined;
	const id = input === undefined ? activeId : input.tabId;
	return tabs.find((tab) => tab.id === id);
}

/**
 * The tabs an Action that acts on several takes, as VS Code's commands resolve them: the tab it names
 * first, then the others a list names with it, or else those selected with it, which a tab's menu and
 * buttons ask for and a key always takes.
 */
export function actedFileTabs(
	tabs: FileTabs,
	workspaceId: string,
	input: WorkbenchFileOverlayTabInput,
): readonly FileTab[] {
	const named = namedFileTab(tabs, workspaceId, input);
	if (named === undefined) return [];
	if (input?.others !== undefined) {
		const others = new Set(input.others);
		return [named, ...tabs.tabs.filter((tab) => tab !== named && others.has(tab.id))];
	}
	const alone = input !== undefined && input.withSelected !== true;
	return alone ? [named] : selectedFileTabs(tabs, named.id);
}

/**
 * The shown Workspace's tabs as its Actions take them. The overlay's own tabs are one row. In a
 * Workspace laid out in Areas, each Area's files are a row, which holds the overlay's own tabs that
 * stand in it among them: the floating window's, and a docked Area's where its row holds some. There
 * a file behind another Tab is not the one the person works in, so nothing without input acts on it,
 * and a file whose Panel is gone is no target.
 */
export function createFileTabTargets({
	areas,
	getTabs,
	workspaceId,
}: {
	/** Null where the overlay is a pop-up of its own, whose row holds every tab. */
	readonly areas: FileTabAreas | null;
	/** Every tab of the Workspace, those its Panels show included. */
	readonly getTabs: () => FileTabs;
	readonly workspaceId: string;
}): FileTabTargets {
	const targetsOf = (tabs: readonly FileTab[]): readonly FileTabTarget[] => {
		const { previewId, stickyCount, tabs: all } = getTabs();
		const places = tabs.some((tab) => tab.panel === true) ? areas?.places() : undefined;
		return tabs.flatMap((tab) => {
			const place = tab.panel === true ? (places ?? NO_PLACES).get(tab.id) : null;
			if (place === undefined) return [];
			const sticky = place === null ? all.indexOf(tab) < stickyCount : place.pinned;
			return [{ place, preview: tab.id === previewId, sticky, tab }];
		});
	};
	const named = (input: WorkbenchFileOverlayTabInput): FileTabTarget | null => {
		const tab = namedFileTab(getTabs(), workspaceId, input);
		const target = tab === undefined ? undefined : targetsOf([tab])[0];
		if (target === undefined) return null;
		return input === undefined && target.place?.shown === false ? null : target;
	};
	return {
		acted: (input) =>
			named(input) === null ? [] : targetsOf(actedFileTabs(getTabs(), workspaceId, input)),
		named,
		row: (input) => {
			const targets = targetsOf(getTabs().tabs);
			const own = targets.filter(({ place }) => place === null);
			const shown = targets.filter(({ place }) => place !== null);
			const beside = input?.others === undefined ? named(input) : null;
			if (beside === null) return [...shown, ...own];
			const floating = areas?.floatingArea() ?? null;
			// A view of the overlay's own stands in the docked row that holds it, else in the window's.
			const areaOf = ({ place, tab }: FileTabTarget): string | null =>
				place === null ? (tab.area ?? floating) : place.terminalContextId;
			const area = areaOf(beside);
			const inArea = shown.filter((target) => areaOf(target) === area);
			const ownInArea = own.filter((target) => areaOf(target) === area);
			if (ownInArea.length === 0) return inArea;
			const order =
				(area === null || area === floating ? areas?.floatingRow() : areas?.dockedRow(area)) ?? [];
			const at = ({ place, tab }: FileTabTarget) => order.indexOf(place?.tabId ?? tab.id);
			return [...inArea, ...ownInArea].sort((left, right) => at(left) - at(right));
		},
	};
}
