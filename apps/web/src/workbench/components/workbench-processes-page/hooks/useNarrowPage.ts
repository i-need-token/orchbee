import * as React from 'react';

/** Below this width a row writes what it says in two lines. */
const NARROW_PAGE_PX = 560;

/** Whether the page is too narrow for its rows' columns, as the browser lays it out. */
export function useNarrowPage(pageReference: React.RefObject<HTMLElement | null>): boolean {
	const [narrow, setNarrow] = React.useState(false);
	React.useLayoutEffect(() => {
		const page = pageReference.current;
		const view = page?.ownerDocument.defaultView;
		if (page === null || view === null || view === undefined) return undefined;
		const measure = (width: number): void => {
			// A page out of sight has no width, and keeps the look it had.
			if (width > 0) setNarrow(width < NARROW_PAGE_PX);
		};
		measure(page.getBoundingClientRect().width);
		const observer = new view.ResizeObserver((entries) => {
			const size = entries.at(-1)?.borderBoxSize[0];
			if (size !== undefined) measure(size.inlineSize);
		});
		observer.observe(page);
		return () => observer.disconnect();
	}, [pageReference]);
	return narrow;
}
