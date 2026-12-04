import { describe, expect, it } from 'vitest';

import {
	layoutPanelBottomBar,
	type PanelBottomBarAddControl,
	type PanelBottomBarLayout,
} from '../layoutPanelBottomBar';

const WIDTHS = Array.from({ length: 141 }, (_, step) => step * 10);
const COUNTS = [1, 2, 4, 8, 16, 40];
const ADD_CONTROLS: readonly PanelBottomBarAddControl[] = ['none', 'button', 'split'];

interface BarCase {
	readonly addControl: PanelBottomBarAddControl;
	readonly count: number;
	readonly layout: PanelBottomBarLayout;
	readonly shown: number | null;
	readonly width: number;
}

/**
 * Bars from one to forty items, with none shown and the first, second and last shown, from no width
 * to a wide one.
 */
const CASES: readonly BarCase[] = COUNTS.flatMap((count) =>
	[null, ...new Set([0, 1, count - 1].filter((position) => position < count))].flatMap((shown) =>
		WIDTHS.flatMap((width) =>
			ADD_CONTROLS.map((addControl) => ({
				addControl,
				count,
				layout: layoutPanelBottomBar(width, count, shown, addControl),
				shown,
				width,
			})),
		),
	),
);

/** The cases a rule fails, by their inputs. */
function failing(rule: (barCase: BarCase) => boolean) {
	return CASES.filter((barCase) => !rule(barCase)).map(({ addControl, count, shown, width }) => ({
		addControl,
		count,
		shown,
		width,
	}));
}

function ascending(values: readonly number[]): boolean {
	return values.every((value, index) => index === 0 || (values[index - 1] ?? value) < value);
}

describe('layoutPanelBottomBar', () => {
	it('shows every item with its name and close button before the bar is measured', () => {
		expect(layoutPanelBottomBar(null, 5, 3, 'split')).toMatchObject({
			closable: true,
			hidden: [],
			named: true,
			shown: [0, 1, 2, 3, 4],
		});
	});

	it('places each item once, in canonical order, keeping the shown item', () => {
		expect(
			failing(({ count, layout, shown }) => {
				const placed = new Set([...layout.shown, ...layout.hidden]);
				return (
					placed.size === count &&
					layout.shown.length + layout.hidden.length === count &&
					[...placed].every((position) => position >= 0 && position < count) &&
					ascending(layout.shown) &&
					ascending(layout.hidden) &&
					(shown === null || layout.shown.includes(shown))
				);
			}),
		).toEqual([]);
	});

	it('moves only trailing items to +N, apart from the shown one', () => {
		expect(
			failing(({ layout, shown }) => {
				const lastKept = Math.max(...layout.shown.filter((position) => position !== shown));
				return layout.hidden.every((position) => position > lastKept);
			}),
		).toEqual([]);
	});

	it('drops the close button first, then names, then moves items to +N', () => {
		expect(
			failing(
				({ layout }) =>
					(!layout.closable || layout.named) && (layout.hidden.length === 0 || !layout.named),
			),
		).toEqual([]);
	});

	it('keeps the close button of the shown item wherever the other items keep theirs', () => {
		expect(failing(({ layout }) => !layout.closable || layout.shownClosable)).toEqual([]);
	});

	it('never lets items outgrow a bar that holds more than the items it must keep', () => {
		expect(
			failing(
				({ layout, width }) =>
					layout.shown.length <= 1 || layout.itemWidth * layout.shown.length <= width,
			),
		).toEqual([]);
	});

	it('gives up nothing as the bar widens, and keeps no more room with + than without', () => {
		expect(
			failing(({ addControl, count, layout, shown, width }) => {
				const narrower = layoutPanelBottomBar(Math.max(width - 10, 0), count, shown, addControl);
				const withoutAdd = layoutPanelBottomBar(width, count, shown, 'none');
				return (
					layout.itemWidth <= withoutAdd.itemWidth &&
					layout.itemWidth >= narrower.itemWidth &&
					layout.shown.length >= narrower.shown.length &&
					(!narrower.named || layout.named) &&
					(!narrower.closable || layout.closable) &&
					(!narrower.shownClosable || layout.shownClosable)
				);
			}),
		).toEqual([]);
	});
});
