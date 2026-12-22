import * as React from 'react';

/** The narrowest row that spares the Session switcher its place, without the window's buttons' own. */
const ROOMY = 480;

/**
 * Says through `report` whether the row at the window's top start is wide enough for the Session
 * switcher beside the sidebar button; a narrower one needs that place for its Tabs, and one `below` the
 * window's buttons is narrower still. `parts` names the places the row keeps for others, and a row
 * that goes takes back what it said.
 */
export function useRowSparesSession(
	row: HTMLElement | null,
	parts: string,
	below: boolean,
	report: ((spares: boolean) => void) | undefined,
): void {
	React.useLayoutEffect(() => {
		if (row === null || report === undefined) return undefined;
		const end = [...row.querySelectorAll<HTMLElement>('[data-tab-row-fixed="end"]')];
		const measure = (): void => {
			if (row.offsetWidth === 0) return;
			report(
				!below && end.reduce((left, part) => left - part.offsetWidth, row.offsetWidth) >= ROOMY,
			);
		};
		measure();
		const sizes = new ResizeObserver(measure);
		for (const element of [row, ...end]) sizes.observe(element);
		return () => {
			sizes.disconnect();
			report(true);
		};
	}, [below, parts, report, row]);
}
