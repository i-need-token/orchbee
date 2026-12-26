import type * as React from 'react';

import type { FloatingFrameBox, FloatingFrameRegions } from '../model';

/** The Workbench's elements whose boxes place a floating frame. */
export interface FloatingFrameRegionElements {
	/** Changes with the layout, which can move the others without giving them another size. */
	readonly arrangement: string;
	/** The File Bar while it docks in the layout; null while it does not. */
	readonly fileBar: HTMLElement | null;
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
	fileBar,
	root,
	terminalArea,
}: FloatingFrameRegionElements): FloatingFrameRegions | null {
	if (root.current === null || terminalArea === null) return null;
	const origin = root.current.getBoundingClientRect();
	const area = terminalArea.getBoundingClientRect();
	const barBox = fileBar?.getBoundingClientRect() ?? null;
	const bar = barBox === null ? null : shared(area, barBox);
	// A File Bar with a column of its own stands beside the terminal area, in the window below the
	// 36px row all the same, where the frame may lie over it.
	const below = new DOMRectReadOnly(origin.left, area.top, origin.width, area.height);
	const docked = barBox === null ? null : shared(below, barBox);
	const beside = bar !== null && bar.height > area.height - 1;
	const atLeft = beside && bar.left < area.left + 1;
	const atRight = beside && !atLeft && bar.right > area.right - 1;
	const left = atLeft ? bar.right : area.left;
	const right = atRight ? bar.left : area.right;
	const boxOf = (rect: DOMRectReadOnly): FloatingFrameBox => ({
		height: rect.height,
		left: rect.left - origin.left,
		top: rect.top - origin.top,
		width: rect.width,
	});
	return {
		dockedFileBar: docked === null ? null : boxOf(docked),
		fileBar: bar === null || atLeft || atRight ? null : boxOf(bar),
		sidebar: area.left - origin.left,
		terminal: boxOf(new DOMRectReadOnly(left, area.top, right - left, area.height)),
		width: origin.width,
	};
}

/** The part of `area` that `other` takes; null where they do not meet. */
function shared(area: DOMRectReadOnly, other: DOMRectReadOnly): DOMRectReadOnly | null {
	const left = Math.max(area.left, other.left);
	const top = Math.max(area.top, other.top);
	const width = Math.min(area.right, other.right) - left;
	const height = Math.min(area.bottom, other.bottom) - top;
	return width > 0 && height > 0 ? new DOMRectReadOnly(left, top, width, height) : null;
}
