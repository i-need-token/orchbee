import * as React from 'react';

import type { WorkbenchQuickPickRow } from '../../../../../model/WorkbenchQuickInputSessions';
import type {
	WorkbenchQuickPickView,
	WorkbenchQuickPickViewport,
} from '../../../../../model/WorkbenchQuickPickViewport';

/**
 * What a pick's list draws, which settles each time it is drawn: what was drawn first is measured,
 * and the list scrolled to where it should be, before the browser paints. The active item shows as
 * the list opens on it and as the keys move it.
 */
export function useQuickPickView(
	listReference: React.RefObject<HTMLElement | null>,
	viewport: WorkbenchQuickPickViewport,
	rows: readonly WorkbenchQuickPickRow[],
	activeId: string | null,
): WorkbenchQuickPickView {
	const view = React.useSyncExternalStore(viewport.subscribe, () =>
		viewport.viewOf(rows, activeId),
	);
	const [, redraw] = React.useReducer((count: number) => count + 1, 0);
	React.useLayoutEffect(() => {
		const list = listReference.current;
		return list === null ? undefined : viewport.attach(list);
	}, [listReference, viewport]);
	React.useLayoutEffect(() => {
		if (activeId !== null) viewport.reveal();
	}, [activeId, viewport]);
	React.useLayoutEffect(() => {
		viewport.settle();
		if (viewport.viewOf(rows, activeId) !== view) redraw();
	}, [activeId, rows, view, viewport]);
	return view;
}
