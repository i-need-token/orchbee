import * as React from 'react';

/**
 * A row's content width as the browser lays it out, which decides how many of its items keep a
 * place, as the bottom bar's child items and the title bar's content tabs do; null until the first
 * layout.
 */
export function usePanelRowWidth(barReference: React.RefObject<HTMLElement | null>): number | null {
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
