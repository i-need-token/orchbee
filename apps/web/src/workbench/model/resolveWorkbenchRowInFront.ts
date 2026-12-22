import type { WorkbenchFloatingWindows } from './WorkbenchFloatingWindows';
import type {
	WorkbenchProjectWorkspaceRuntime,
	WorkbenchTerminalContext,
} from './WorkbenchProjectWorkspaceRuntime';

/** What a row of Tabs holds: a Tab of its Area, or a view this window alone has, as a new file. */
export type WorkbenchRowTab =
	| { readonly id: string; readonly kind: 'own-view'; readonly workspaceId: string }
	| { readonly id: string; readonly kind: 'tab' };

/** A row of Tabs as the window shows it, and which of them shows. */
export interface WorkbenchRowInFront {
	/** Null while none shows. */
	readonly shownId: string | null;
	readonly tabs: readonly WorkbenchRowTab[];
}

function areaRow(context: WorkbenchTerminalContext | null): WorkbenchRowInFront {
	const { activeTabId = null, tabs = [] } = context?.tabModel.getSnapshot() ?? {};
	return { shownId: activeTabId, tabs: tabs.map(({ id }) => ({ id, kind: 'tab' })) };
}

/**
 * The row the next, the previous and the numbered Tab are in: the large floating window's, which
 * holds its Area's Tabs and then the views this window alone has, else that of the Area the keys act
 * on.
 */
export function resolveWorkbenchRowInFront(
	runtime: WorkbenchProjectWorkspaceRuntime,
	windows: WorkbenchFloatingWindows,
): WorkbenchRowInFront {
	const { activeLocation } = runtime.getSnapshot();
	if (activeLocation.kind === 'workspace') {
		const { workspaceId } = activeLocation;
		const { areaId, front, mode, ownViews } = windows.of(workspaceId);
		if (mode.kind === 'open' && ownViews.ids.length > 0) {
			const area = areaRow(areaId === null ? null : runtime.getTerminalContext(areaId));
			return {
				shownId: front === 'own-views' ? ownViews.shownId : area.shownId,
				tabs: [
					...area.tabs,
					...ownViews.ids.map((id): WorkbenchRowTab => ({ id, kind: 'own-view', workspaceId })),
				],
			};
		}
	}
	return areaRow(runtime.getFocusedTerminalContext());
}
