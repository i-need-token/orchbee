import * as React from 'react';

import { shareTabRow } from '../../../utils/shareTabRow';

/** The narrowest row that spares the Session switcher its place, without the window's buttons' own. */
const ROOMY = 480;
/** The Session switcher at its widest, with the space after it. */
const WIDEST_SWITCHER = 208;

/**
 * Says through `report` whether the row at the window's top start is wide enough for the Session
 * switcher after the sidebar button, whose place there is `leading`; a narrower one needs that room
 * for its Tabs, and one `below` the window's buttons is narrower still. It goes by the switcher at its
 * widest, never by the one that shows, whose going would take the reason for it along. `parts` names
 * the places the row keeps for others, and a row that goes takes back what it said.
 */
export function useRowSparesSession(
	row: HTMLElement | null,
	leading: HTMLElement | null,
	tabs: number,
	parts: string,
	below: boolean,
	report: ((spares: boolean) => void) | undefined,
): void {
	React.useLayoutEffect(() => {
		if (row === null || leading === null || report === undefined) return undefined;
		const end = [...row.querySelectorAll<HTMLElement>('[data-tab-row-fixed="end"]')];
		const measure = (): void => {
			if (row.offsetWidth === 0) return;
			const width = end.reduce((left, part) => left - part.offsetWidth, row.offsetWidth);
			const beside = width - leading.offsetWidth - WIDEST_SWITCHER;
			report(!below && width >= ROOMY && shareTabRow(beside, tabs).newTab);
		};
		measure();
		const sizes = new ResizeObserver(measure);
		for (const element of [row, leading, ...end]) sizes.observe(element);
		return () => {
			sizes.disconnect();
			report(true);
		};
	}, [below, leading, parts, report, row, tabs]);
}
