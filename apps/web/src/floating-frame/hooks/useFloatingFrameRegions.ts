import * as React from 'react';
import { flushSync } from 'react-dom';

import type { FloatingFrameBox, FloatingFrameRegions } from '../model';
import { measureFloatingFrameRegions, type FloatingFrameRegionElements } from '../utils';

function sameBox(left: FloatingFrameBox | null, right: FloatingFrameBox | null): boolean {
	return (
		left === right ||
		(left !== null &&
			right !== null &&
			left.left === right.left &&
			left.top === right.top &&
			left.width === right.width &&
			left.height === right.height)
	);
}

function sameRegions(left: FloatingFrameRegions, right: FloatingFrameRegions): boolean {
	return (
		left.width === right.width &&
		left.sidebar === right.sidebar &&
		sameBox(left.terminal, right.terminal) &&
		sameBox(left.fileBar, right.fileBar) &&
		sameBox(left.dockedFileBar, right.dockedFileBar)
	);
}

/**
 * Measures what a floating frame lies over before it paints, and again whenever the window or the
 * terminal area changes size, while `active`. Showing, hiding or resizing any column resizes the
 * terminal area or the File Bar in it, so observing them with the root sees those changes; a layout
 * that moves them at the same size measures again, and the new observer's first report measures once
 * more after the panels settle. An observer reports after layout and
 * before paint, so picture-in-picture, which keeps inside the terminal area, moves in the frame the
 * terminal area changes in. Null until the elements exist.
 */
export function useFloatingFrameRegions(
	elements: FloatingFrameRegionElements,
	active: boolean,
): FloatingFrameRegions | null {
	const [regions, setRegions] = React.useState<FloatingFrameRegions | null>(null);
	React.useLayoutEffect(() => {
		const root = elements.root.current;
		const { fileBar, terminalArea } = elements;
		if (!active || root === null || terminalArea === null) return undefined;
		const measure = (): void => {
			const measured = measureFloatingFrameRegions(elements);
			setRegions((current) =>
				current !== null && measured !== null && sameRegions(current, measured)
					? current
					: measured,
			);
		};
		measure();
		const observer = new ResizeObserver(() => flushSync(measure));
		observer.observe(root);
		observer.observe(terminalArea);
		if (fileBar !== null) observer.observe(fileBar);
		return () => observer.disconnect();
	}, [active, elements]);
	return regions;
}
