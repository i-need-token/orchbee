import * as React from 'react';

/** What a Panel's title bar keeps for the start of the name and for its own ⋯ and close button. */
const KEPT_PX = 159;
/** What the button of a title action takes of the rest. */
const BUTTON_PX = 24;

/**
 * How many buttons of what a Panel holds find room in its title bar, which is as wide as its body;
 * undefined until the body has a width.
 */
export function usePanelTitleRoom(
	bodyReference: React.RefObject<HTMLElement | null>,
): number | undefined {
	const [room, setRoom] = React.useState<number>();
	React.useLayoutEffect(() => {
		const body = bodyReference.current;
		if (body === null) return undefined;
		const measure = (): void => {
			const width = body.offsetWidth;
			if (width > 0) setRoom(Math.max(0, Math.floor((width - KEPT_PX) / BUTTON_PX)));
		};
		measure();
		const sizes = new ResizeObserver(measure);
		sizes.observe(body);
		return () => sizes.disconnect();
	}, [bodyReference]);
	return room;
}
