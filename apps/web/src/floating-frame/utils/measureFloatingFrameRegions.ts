import type * as React from 'react';

import type { FloatingFrameRegions } from '../model';

/** The Workbench's elements whose boxes place a floating frame. */
export interface FloatingFrameRegionElements {
	/** The Workbench root, whose top-left corner the boxes are measured from. */
	readonly root: React.RefObject<HTMLElement | null>;
	/**
	 * The terminal area, from the 36px row down to the window's bottom: the element itself, since a
	 * layout that changes its shape may make it anew. Null until it is in the document.
	 */
	readonly terminalArea: HTMLElement | null;
}

/** What a floating frame lies over now; null until the elements exist. */
export function measureFloatingFrameRegions({
	root,
	terminalArea,
}: FloatingFrameRegionElements): FloatingFrameRegions | null {
	if (root.current === null || terminalArea === null) return null;
	const origin = root.current.getBoundingClientRect();
	const area = terminalArea.getBoundingClientRect();
	return {
		terminal: {
			height: area.height,
			left: area.left - origin.left,
			top: area.top - origin.top,
			width: area.width,
		},
		width: origin.width,
	};
}
