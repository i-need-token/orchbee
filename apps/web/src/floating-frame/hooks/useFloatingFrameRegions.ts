import * as React from 'react';
import { flushSync } from 'react-dom';

import type { FloatingFrameRegions } from '../model';
import { measureFloatingFrameRegions, type FloatingFrameRegionElements } from '../utils';

function sameRegions(left: FloatingFrameRegions, right: FloatingFrameRegions): boolean {
	return (
		left.width === right.width &&
		left.terminal.left === right.terminal.left &&
		left.terminal.top === right.terminal.top &&
		left.terminal.width === right.terminal.width &&
		left.terminal.height === right.terminal.height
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
	fileBarPosition: 'left' | 'right',
	active: boolean,
): FloatingFrameRegions | null {
	const [regions, setRegions] = React.useState<FloatingFrameRegions | null>(null);
	React.useLayoutEffect(() => {
		const root = elements.root.current;
		const { terminalArea } = elements;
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
		return () => observer.disconnect();
	}, [active, elements, fileBarPosition]);
	return regions;
}
