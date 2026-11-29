import * as React from 'react';

const PLACE = '--ob-comp-workbench-session-switcher-inline-size';

/**
 * Widens the sidebar button's place in the chrome beneath it by the Session switcher floating after
 * the button: the switcher's width and the 8 px after it, so that chrome keeps clear of the switcher
 * as it keeps clear of the button. It writes the Workbench root's custom property as the switcher's
 * width changes, so a longer label never renders the Workbench again.
 */
export function useWorkbenchSessionSwitcherPlace(
	rootReference: React.RefObject<HTMLElement | null>,
	floating: boolean,
): React.RefObject<HTMLDivElement | null> {
	const switcherReference = React.useRef<HTMLDivElement | null>(null);
	// Before paint, so the chrome never shows the switcher over it for a frame.
	React.useLayoutEffect(() => {
		const root = rootReference.current;
		const switcher = switcherReference.current;
		if (!floating || root === null || switcher === null) return undefined;
		const update = () => {
			root.style.setProperty(
				PLACE,
				`calc(${switcher.getBoundingClientRect().width}px + var(--ob-ref-space-2))`,
			);
		};
		update();
		const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null;
		observer?.observe(switcher);
		return () => {
			observer?.disconnect();
			root.style.removeProperty(PLACE);
		};
	}, [floating, rootReference]);
	return switcherReference;
}
