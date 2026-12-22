import {
	measureFloatingFrameRegions,
	type FloatingFramePipPosition,
	type FloatingFrameRegionElements,
} from '../../floating-frame';

type Corner = FloatingFramePipPosition['corner'];

/** The docked Panels' contents that begin at their top, unlike a terminal, whose latest is at its foot. */
const READ_FROM_TOP =
	'[data-slot="workbench-docked-area"] :is([data-slot="workbench-panel-file"], [data-slot="workbench-panel-page"])';
/** How far into the terminal area its top corner is looked at, past the row of Tabs and a Panel's bar. */
const INSIDE = 80;

/** Whether what shows at the terminal area's top `side` corner begins at its top. */
export function beginsAtTopOf(
	regions: FloatingFrameRegionElements,
	side: 'left' | 'right',
): boolean {
	const measured = measureFloatingFrameRegions(regions);
	const root = regions.root.current;
	if (measured === null || root === null) return false;
	const origin = root.getBoundingClientRect();
	const { terminal } = measured;
	const left = origin.left + terminal.left;
	const top = origin.top + terminal.top;
	const x = side === 'left' ? left + INSIDE : left + terminal.width - INSIDE;
	return [...root.querySelectorAll(READ_FROM_TOP)].some((content) => {
		if (!content.checkVisibility({ visibilityProperty: true })) return false;
		const box = content.getBoundingClientRect();
		return box.left < x && box.right > x && box.top < top + INSIDE && box.bottom > top + INSIDE;
	});
}

/**
 * The terminal area's corners in the order picture-in-picture prefers them, the right ones first: on
 * either side the one that hides neither the beginning of what is read from its top nor the foot of a
 * terminal, and those that hide one after both.
 */
export function pipCornersByPreference(regions: FloatingFrameRegionElements): readonly Corner[] {
	const right: readonly Corner[] = ['bottom-right', 'top-right'];
	const left: readonly Corner[] = ['bottom-left', 'top-left'];
	const [firstRight, thenRight] = beginsAtTopOf(regions, 'right') ? right : [...right].reverse();
	const [firstLeft, thenLeft] = beginsAtTopOf(regions, 'left') ? left : [...left].reverse();
	return [firstRight, firstLeft, thenRight, thenLeft].filter((corner) => corner !== undefined);
}
