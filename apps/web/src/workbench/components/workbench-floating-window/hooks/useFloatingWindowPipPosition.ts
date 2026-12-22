import * as React from 'react';

import {
	FLOATING_FRAME_PIP_LOWER_POSITION,
	type FloatingFramePipPosition,
} from '../../../../floating-frame';
import type { WorkbenchFloatingFrameLayout } from '../../../types/workbench-floating-frame';

/** The docked Panels' contents that begin at their top, unlike a terminal, whose latest is at its foot. */
const READ_FROM_TOP =
	'[data-slot="workbench-docked-area"] :is([data-slot="workbench-panel-file"], [data-slot="workbench-panel-page"])';
/** How far into the terminal area its top right is looked at, past the row of Tabs and a Panel's bar. */
const INSIDE = 80;

/** Whether what shows at the terminal area's top right begins at its top. */
function beginsAtTopRight(area: HTMLElement): boolean {
	const { right, top } = area.getBoundingClientRect();
	return [...area.ownerDocument.querySelectorAll(READ_FROM_TOP)].some((content) => {
		if (!content.checkVisibility({ visibilityProperty: true })) return false;
		const box = content.getBoundingClientRect();
		return box.right > right - INSIDE && box.top < top + INSIDE && box.bottom > top + INSIDE;
	});
}

/**
 * Where picture-in-picture shows: where a drag left it, or until one moves it the frame's own place,
 * at the top right, which leaves the foot of a terminal beneath it in sight. Over a docked file or web
 * page it comes up at the bottom right instead, where it hides neither's beginning and pushes no page
 * down. It stays where it came up while other content comes beneath it.
 */
export function useFloatingWindowPipPosition(
	{ pipPosition, regions }: Pick<WorkbenchFloatingFrameLayout, 'pipPosition' | 'regions'>,
	pip: boolean,
	workspaceId: string,
): FloatingFramePipPosition | null {
	const { terminalArea } = regions;
	const [lower, setLower] = React.useState(false);
	React.useLayoutEffect(() => {
		if (pip && terminalArea !== null) setLower(beginsAtTopRight(terminalArea));
	}, [pip, terminalArea, workspaceId]);
	return pipPosition ?? (lower ? FLOATING_FRAME_PIP_LOWER_POSITION : null);
}
