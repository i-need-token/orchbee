import * as React from 'react';

import type { WorkbenchFloatingAreaModes } from '../model/WorkbenchFloatingAreaModes';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';

/** The docked Area of Tabs: its Tab row and the terminal area its Panels fill. */
const DOCKED_AREA = '[data-slot="workbench-tab-bar"], [data-slot="workbench-tab-content"]';

/**
 * Keeps which Area of Tabs this window's keys act on, as the spec's click-to-focus rule has it: a
 * press or focus inside a floating window gives it the keys, one in the docked Area's Tab row or
 * Panels gives them back, and anywhere else, as the Sidebar or the File Bar, leaves them where they
 * were. A window shrunk to picture-in-picture gives them back, as the terminal takes the keys first.
 */
export function useWorkbenchAreaFocus(
	runtime: WorkbenchProjectWorkspaceRuntime,
	modes: WorkbenchFloatingAreaModes,
	rootReference: React.RefObject<HTMLElement | null>,
): void {
	React.useEffect(() => {
		const root = rootReference.current;
		if (root === null) return undefined;
		const { ownerDocument } = root;
		const take = (event: Event): void => {
			const { target } = event;
			if (!(target instanceof Element) || !root.contains(target)) return;
			const floating = target.closest('[data-slot="workbench-floating-window"]');
			if (floating !== null) {
				runtime.focusArea(floating.getAttribute('data-terminal-context-id'));
			} else if (target.closest(DOCKED_AREA) !== null) {
				runtime.focusArea(null);
			}
		};
		ownerDocument.addEventListener('pointerdown', take, true);
		ownerDocument.addEventListener('focusin', take, true);
		return () => {
			ownerDocument.removeEventListener('pointerdown', take, true);
			ownerDocument.removeEventListener('focusin', take, true);
		};
	}, [rootReference, runtime]);
	React.useEffect(
		() =>
			modes.subscribe(() => {
				const focused = runtime.getFocusedArea();
				if (focused !== null && modes.modeOf(focused) === 'pip') runtime.focusArea(null);
			}),
		[modes, runtime],
	);
}
