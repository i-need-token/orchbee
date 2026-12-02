import * as React from 'react';

/**
 * The bottom bar's content width as the browser lays it out, which decides how many items keep a
 * place on the bar; null until the first layout.
 */
export function usePanelBottomBarWidth(
	barReference: React.RefObject<HTMLElement | null>,
): number | null {
	const [width, setWidth] = React.useState<number | null>(null);
	React.useLayoutEffect(() => {
		const bar = barReference.current;
		const ownerWindow = bar?.ownerDocument.defaultView;
		if (bar === null || bar === undefined || !ownerWindow) return undefined;
		const observer = new ownerWindow.ResizeObserver((entries) => {
			const size = entries.at(-1)?.contentRect;
			if (size !== undefined) setWidth(size.width);
		});
		observer.observe(bar);
		return () => observer.disconnect();
	}, [barReference]);
	return width;
}
