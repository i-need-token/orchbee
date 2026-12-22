import * as React from 'react';

/** Below this width the bar folds Back and Forward into `⋯`, so that the address keeps its room. */
const NARROW_BAR_PX = 320;

/** Whether the bar is too narrow for all its buttons, as the browser lays it out. */
export function useNarrowAddressBar(barReference: React.RefObject<HTMLElement | null>): boolean {
	const [narrow, setNarrow] = React.useState(false);
	React.useLayoutEffect(() => {
		const bar = barReference.current;
		const view = bar?.ownerDocument.defaultView;
		if (bar === null || view === null || view === undefined) return undefined;
		const measure = (width: number): void => setNarrow(width > 0 && width < NARROW_BAR_PX);
		measure(bar.getBoundingClientRect().width);
		const observer = new view.ResizeObserver((entries) => {
			const size = entries.at(-1)?.borderBoxSize[0];
			if (size !== undefined) measure(size.inlineSize);
		});
		observer.observe(bar);
		return () => observer.disconnect();
	}, [barReference]);
	return narrow;
}
