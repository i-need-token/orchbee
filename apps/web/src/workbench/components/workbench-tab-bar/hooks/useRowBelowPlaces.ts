import * as React from 'react';

import { shareTabRow } from '../../../utils/shareTabRow';

/**
 * Whether a Tab row along the window's top stands below the `places` it keeps for the buttons that
 * float there, because beside them it has no room for + after its shown Tab. The places then have a
 * band of their own above the row, as wide as the row.
 */
export function useRowBelowPlaces(
	row: HTMLElement | null,
	places: readonly (HTMLElement | null)[],
	tabs: number,
): boolean {
	const [below, setBelow] = React.useState(false);
	const [leading = null, trailing = null] = places;
	React.useLayoutEffect(() => {
		if (row === null) return undefined;
		const kept = [leading, trailing].filter((place) => place !== null);
		const measure = (): void => {
			// A row that does not show has no width to go by, and stays where it was.
			if (row.offsetWidth === 0) return;
			const width = kept.reduce((left, place) => left - place.offsetWidth, row.offsetWidth);
			setBelow(kept.length > 0 && !shareTabRow(width, tabs).newTab);
		};
		measure();
		const sizes = new ResizeObserver(measure);
		for (const element of [row, ...kept]) sizes.observe(element);
		return () => sizes.disconnect();
	}, [leading, row, tabs, trailing]);
	return below;
}
