import * as React from 'react';

import { placeFloatingWindowPicture } from '../utils/placeFloatingWindowPicture';

interface UseFloatingWindowPictureOptions {
	readonly active: boolean;
	/** What picture-in-picture shows its content in. */
	readonly body: HTMLElement | null;
	/** What lies over the foot of `body`, hiding the picture there. */
	readonly foot: HTMLElement | null;
	/** How far down the content the picture must show, from 0 to 1; null shows all of it. */
	readonly keep: number | null;
	/** The content, which keeps the size it has in the large window. */
	readonly stage: HTMLElement | null;
}

/** Draws `stage` into `body` as a picture while `active`, and follows the size of both. */
export function useFloatingWindowPicture({
	active,
	body,
	foot,
	keep,
	stage,
}: UseFloatingWindowPictureOptions): void {
	React.useLayoutEffect(() => {
		if (!active || body === null || stage === null) return undefined;
		const place = (): void => {
			if (stage.offsetHeight === 0 || stage.offsetWidth === 0) return;
			const { blockStart, inlineStart, scale } = placeFloatingWindowPicture(
				{ height: stage.offsetHeight, width: stage.offsetWidth },
				{ height: body.clientHeight - (foot?.offsetHeight ?? 0), width: body.clientWidth },
				keep,
			);
			const { style } = stage;
			style.setProperty(
				'--ob-comp-workbench-floating-window-picture-block-start',
				`${blockStart}px`,
			);
			style.setProperty(
				'--ob-comp-workbench-floating-window-picture-inline-start',
				`${inlineStart}px`,
			);
			style.setProperty('--ob-comp-workbench-floating-window-picture-scale', String(scale));
		};
		place();
		const observer = new ResizeObserver(place);
		observer.observe(body);
		observer.observe(stage);
		return () => {
			observer.disconnect();
		};
	}, [active, body, foot, keep, stage]);
}
