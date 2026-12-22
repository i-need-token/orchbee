import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import {
	FLOATING_FRAME_PIP_LOWER_POSITION,
	type FloatingFramePipPosition,
} from '../../../../floating-frame';
import type { WorkbenchFloatingFrameLayout } from '../../../types/workbench-floating-frame';
import { beginsAtTopOf } from '../../../utils/workbench-pip-corners';

/**
 * Where picture-in-picture shows: where a drag left it, or until one moves it the frame's own place,
 * at the top right, which leaves the foot of a terminal beneath it in sight. Over a docked file or web
 * page it comes up at the bottom right instead, where it hides neither's beginning and pushes no page
 * down. It stays where it came up while other content comes beneath it.
 */
export function useFloatingWindowPipPosition(
	{ pipPosition, regions }: Pick<WorkbenchFloatingFrameLayout, 'pipPosition' | 'regions'>,
	/** Whether it shows, or offers its place to a drag. */
	stands: boolean,
	workspaceId: string,
): FloatingFramePipPosition | null {
	const { terminalArea } = regions;
	const [lower, setLower] = React.useState(false);
	const beginsAtTop = useMemoizedFn(() => beginsAtTopOf(regions, 'right'));
	React.useLayoutEffect(() => {
		if (stands && terminalArea !== null) setLower(beginsAtTop());
	}, [beginsAtTop, stands, terminalArea, workspaceId]);
	return pipPosition ?? (lower ? FLOATING_FRAME_PIP_LOWER_POSITION : null);
}
