import { readFloatingRow } from './readFloatingRow';
import type { WorkbenchFloatingWindows } from './WorkbenchFloatingWindows';
import type {
	WorkbenchProjectWorkspaceRuntime,
	WorkbenchTerminalContext,
} from './WorkbenchProjectWorkspaceRuntime';

interface RowTab {
	readonly group: string | null;
	readonly id: string;
	readonly pinned: boolean;
}

/** What a row of Tabs holds: a Tab of its Area, or a view this window alone has, as a new file. */
export type WorkbenchRowTab =
	| (RowTab & { readonly kind: 'own-view'; readonly workspaceId: string })
	| (RowTab & { readonly kind: 'tab' });

/** A row of Tabs as the window shows it, and which of them shows. */
export interface WorkbenchRowInFront {
	/** The Tabs chosen together, the one that shows among them. */
	readonly selectedIds: ReadonlySet<string>;
	/** Null while none shows. */
	readonly shownId: string | null;
	readonly tabs: readonly WorkbenchRowTab[];
}

const NO_ROW: WorkbenchRowInFront = { selectedIds: new Set(), shownId: null, tabs: [] };

function areaRow(context: WorkbenchTerminalContext | null): WorkbenchRowInFront {
	if (context === null) return NO_ROW;
	const { activeTabId, selectedTabIds, tabs } = context.tabModel.getSnapshot();
	return {
		selectedIds: selectedTabIds,
		shownId: activeTabId,
		tabs: tabs.map(({ group, id, pinned }) => ({ group, id, kind: 'tab', pinned })),
	};
}

/**
 * The row that the next, the previous and the numbered Tab are in and that the commands for the active
 * Tab act on: the large floating window's, which holds its Area's Tabs and the views this window alone
 * has among them, else that of the Area the keys act on.
 */
export function resolveWorkbenchRowInFront(
	runtime: WorkbenchProjectWorkspaceRuntime,
	windows: WorkbenchFloatingWindows,
): WorkbenchRowInFront {
	const { activeLocation } = runtime.getSnapshot();
	if (activeLocation.kind === 'workspace') {
		const { workspaceId } = activeLocation;
		const { areaId, front, mode, ownViews } = windows.of(workspaceId);
		if (mode.kind === 'open' && !windows.keysBeside(workspaceId) && ownViews.tabs.length > 0) {
			const area = areaRow(areaId === null ? null : runtime.getTerminalContext(areaId));
			const held = new Map<string, WorkbenchRowTab>(area.tabs.map((tab) => [tab.id, tab]));
			for (const { id, pinned } of ownViews.tabs) {
				held.set(id, { group: null, id, kind: 'own-view', pinned, workspaceId });
			}
			const { shownId } = ownViews;
			return {
				...(front === 'area'
					? area
					: { selectedIds: new Set(shownId === null ? [] : [shownId]), shownId }),
				tabs: readFloatingRow(runtime, windows, workspaceId).flatMap((id) => held.get(id) ?? []),
			};
		}
	}
	return areaRow(runtime.getFocusedTerminalContext());
}
