import * as React from 'react';

/**
 * Whether an element is narrower than `pixels`, as the browser lays it out; watched only while
 * `watched`, and false until the first layout.
 */
export function useNarrowerThan(
	watchedElement: React.RefObject<HTMLElement | null>,
	pixels: number,
	watched: boolean,
): boolean {
	const [narrower, setNarrower] = React.useState(false);
	React.useLayoutEffect(() => {
		const element = watchedElement.current;
		const ownerWindow = element?.ownerDocument.defaultView;
		if (!watched || element === null || element === undefined || !ownerWindow) return undefined;
		const observer = new ownerWindow.ResizeObserver((entries) => {
			const size = entries.at(-1)?.contentRect;
			if (size !== undefined) setNarrower(size.width < pixels);
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, [pixels, watched, watchedElement]);
	return watched && narrower;
}
