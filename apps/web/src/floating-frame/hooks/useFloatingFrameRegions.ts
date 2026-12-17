import * as React from 'react';
import { flushSync } from 'react-dom';

import type { FloatingFrameRegions } from '../model';

/** The Workbench's elements whose boxes place a floating frame. */
export interface FloatingFrameRegionElements {
	/** The Workbench root, whose top-left corner the boxes are measured from. */
	readonly root: React.RefObject<HTMLElement | null>;
	/** The Sidebar's panel, read only while the Sidebar shows docked. */
	readonly sidebar: React.RefObject<HTMLElement | null>;
	/**
	 * The terminal area, from the 36px row down to the window's bottom: the element itself, since a
	 * layout that changes its shape may make it anew. Null until it is in the document.
	 */
	readonly terminalArea: HTMLElement | null;
}

function sameRegions(left: FloatingFrameRegions, right: FloatingFrameRegions): boolean {
	return (
		left.width === right.width &&
		left.terminal.left === right.terminal.left &&
		left.terminal.top === right.terminal.top &&
		left.terminal.width === right.terminal.width &&
		left.terminal.height === right.terminal.height &&
		left.sidebar?.left === right.sidebar?.left &&
		left.sidebar?.right === right.sidebar?.right
	);
}

/**
 * Measures what a floating frame lies over before it paints, and again whenever the window or the
 * terminal area changes size, while `active`. Showing, hiding or resizing any column resizes the
 * terminal area, so observing it with the root sees those changes; moving the File Bar to the other
 * side shifts the terminal area at the same size, so a move measures again, and the new observer's
 * first report measures once more after the panels settle. An observer reports after layout and
 * before paint, so picture-in-picture, which keeps inside the terminal area, moves in the frame the
 * terminal area changes in. Null until the elements exist.
 */
export function useFloatingFrameRegions(
	elements: FloatingFrameRegionElements,
	sidebarDocked: boolean,
	fileBarPosition: 'left' | 'right',
	active: boolean,
): FloatingFrameRegions | null {
	const [regions, setRegions] = React.useState<FloatingFrameRegions | null>(null);
	React.useLayoutEffect(() => {
		const root = elements.root.current;
		const { terminalArea } = elements;
		if (!active || root === null || terminalArea === null) return undefined;
		const measure = (): void => {
			const origin = root.getBoundingClientRect();
			const area = terminalArea.getBoundingClientRect();
			const sidebar = sidebarDocked
				? (elements.sidebar.current?.getBoundingClientRect() ?? null)
				: null;
			const measured: FloatingFrameRegions = {
				sidebar:
					sidebar === null
						? null
						: { left: sidebar.left - origin.left, right: sidebar.right - origin.left },
				terminal: {
					height: area.height,
					left: area.left - origin.left,
					top: area.top - origin.top,
					width: area.width,
				},
				width: origin.width,
			};
			setRegions((current) =>
				current !== null && sameRegions(current, measured) ? current : measured,
			);
		};
		measure();
		const observer = new ResizeObserver(() => flushSync(measure));
		observer.observe(root);
		observer.observe(terminalArea);
		return () => observer.disconnect();
	}, [active, elements, fileBarPosition, sidebarDocked]);
	return regions;
}
