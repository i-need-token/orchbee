import * as React from 'react';

import { shareTabRow, type TabRowShare } from '../utils/shareTabRow';

/** Before the row is measured, and for a row that is not one, everything has room. */
const EVERYTHING: TabRowShare = shareTabRow(Number.MAX_SAFE_INTEGER, 1);

function sameShare(one: TabRowShare, other: TabRowShare): boolean {
	return (
		one.newTab === other.newTab &&
		one.newTabMenu === other.newTabMenu &&
		one.titleActions === other.titleActions
	);
}

/**
 * Follows which controls of a Tab row find room beside its Tabs as the row and its fixed parts change
 * their widths. Those parts, marked `data-tab-row-fixed`, belong to neither, such as the place of the
 * window's own buttons; `parts` names the ones the row has now.
 */
export function useTabRowShare(row: HTMLElement | null, tabs: number, parts: string): TabRowShare {
	const [share, setShare] = React.useState(EVERYTHING);
	React.useLayoutEffect(() => {
		if (row === null) return undefined;
		const fixed = [...row.querySelectorAll<HTMLElement>('[data-tab-row-fixed]')];
		const measure = (): void => {
			// A row that does not show has no width to share out, and keeps what it had.
			if (row.offsetWidth === 0) return;
			const width = fixed.reduce((left, part) => left - part.offsetWidth, row.offsetWidth);
			const next = shareTabRow(width, tabs);
			setShare((before) => (sameShare(before, next) ? before : next));
		};
		measure();
		const sizes = new ResizeObserver(measure);
		for (const element of [row, ...fixed]) sizes.observe(element);
		return () => sizes.disconnect();
	}, [parts, row, tabs]);
	return share;
}
