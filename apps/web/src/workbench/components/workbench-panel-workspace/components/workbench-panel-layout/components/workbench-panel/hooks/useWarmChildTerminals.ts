import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import type { PanelLeaf, TerminalPresentation } from '../../../../../model/panel-workspace-state';

/** How many child terminals of a Panel stay attached, the one its drawer shows among them. */
const WARM_CHILD_TERMINAL_LIMIT = 3;

/**
 * The child terminals a Panel keeps mounted and attached, in the Panel's order: the one its drawer
 * shows and those it showed most recently, up to three. Opening the drawer on one of them shows its
 * picture and takes keys at once; another child attaches as the drawer opens on it. A closed child
 * leaves at once.
 */
export function useWarmChildTerminals(panel: PanelLeaf): readonly TerminalPresentation[] {
	const [recent, setRecent] = React.useState<readonly TerminalPresentationId[]>(() =>
		remember([], panel),
	);
	const next = remember(recent, panel);
	if (next !== recent) setRecent(next);
	return panel.childPresentations.filter((child) => next.includes(child.presentationId));
}

/** The most recent first: the shown child, then those shown before it that the Panel still holds. */
function remember(
	recent: readonly TerminalPresentationId[],
	panel: PanelLeaf,
): readonly TerminalPresentationId[] {
	const shown = panel.activeChildPresentationId;
	const held = recent.filter(
		(presentationId) =>
			presentationId !== shown &&
			panel.childPresentations.some((child) => child.presentationId === presentationId),
	);
	const next = (shown === null ? held : [shown, ...held]).slice(0, WARM_CHILD_TERMINAL_LIMIT);
	return next.length === recent.length &&
		next.every((presentationId, index) => presentationId === recent[index])
		? recent
		: next;
}
