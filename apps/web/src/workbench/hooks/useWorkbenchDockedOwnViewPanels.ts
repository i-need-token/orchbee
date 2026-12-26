import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { FileOverlayPanelView } from '../../file-overlay';
import type { WorkbenchDockedOwnViews } from '../model/WorkbenchDockedOwnViews';

interface WorkbenchDockedOwnViewPanels {
	/** The views of the Panels that show files, and those the docked rows show in front. */
	readonly panelViews: readonly FileOverlayPanelView[];
	/** Takes the place a docked Area draws the view in front into, and null once it has none. */
	readonly setBody: (areaId: string, body: HTMLElement | null) => void;
}

const NO_BODIES: ReadonlyMap<string, HTMLElement> = new Map();
const NO_VIEWS: readonly FileOverlayPanelView[] = [];

/**
 * The views the file overlay draws where Workspaces are laid out in Areas: those of the Panels that
 * show files, and with them the view of this window's own that each docked Area's row shows in front,
 * such as a new file's text, drawn into the place that Area gives it. Such a view has no title bar, so
 * it adds nothing to one.
 */
export function useWorkbenchDockedOwnViewPanels(
	docked: WorkbenchDockedOwnViews,
	panelViews: readonly FileOverlayPanelView[] | undefined,
): WorkbenchDockedOwnViewPanels {
	const [bodies, setBodies] = React.useState(NO_BODIES);
	const setBody = useMemoizedFn((areaId: string, body: HTMLElement | null): void => {
		setBodies((before) => {
			if ((before.get(areaId) ?? null) === body) return before;
			const next = new Map(before);
			if (body === null) next.delete(areaId);
			else next.set(areaId, body);
			return next;
		});
	});
	const rows = React.useSyncExternalStore(docked.subscribe, docked.getSnapshot, docked.getSnapshot);
	const views = React.useMemo(() => {
		const inRows = [...bodies].flatMap(([areaId, element]): FileOverlayPanelView[] => {
			const row = rows.get(areaId);
			const tabId = row === undefined || row.front === 'area' ? null : row.ownViews.shownId;
			if (row === undefined || tabId === null) return [];
			return [
				{
					actionScopeId: `workbench.docked-own-view:${areaId}`,
					contentId: `docked-own-view:${areaId}`,
					element,
					heldElsewhere: false,
					label: row.ownViews.tabs.find(({ id }) => id === tabId)?.title ?? '',
					tabId,
					titleActions: null,
				},
			];
		});
		if (inRows.length === 0) return panelViews ?? NO_VIEWS;
		return [...(panelViews ?? NO_VIEWS), ...inRows];
	}, [bodies, panelViews, rows]);
	return { panelViews: views, setBody };
}
