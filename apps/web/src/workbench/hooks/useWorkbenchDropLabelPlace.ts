import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

/** Where a drop place's label stands, in pixels from the window's top left corner. */
interface WorkbenchDropLabelPlace {
	readonly left: number;
	readonly top: number;
}

/**
 * Where `standIn`, a drop place's label laid out in the place but not drawn there, stands in the
 * window, so that the label can be drawn at that spot above everything in the window: a floating
 * window or a faded picture in picture over the place then never hides it while a drag runs. It is
 * read before each paint after a render and on every frame while `standIn` is there, since the
 * layouts around the place may move it; null until it is read.
 */
export function useWorkbenchDropLabelPlace(
	standIn: HTMLElement | null,
): WorkbenchDropLabelPlace | null {
	const [place, setPlace] = React.useState<WorkbenchDropLabelPlace | null>(null);
	const read = useMemoizedFn(() => {
		if (standIn === null) return;
		const { left, top } = standIn.getBoundingClientRect();
		setPlace((current) =>
			current?.left === left && current.top === top ? current : { left, top },
		);
	});
	React.useLayoutEffect(() => {
		read();
	});
	React.useEffect(() => {
		const view = standIn?.ownerDocument.defaultView;
		if (standIn === null || !view) return undefined;
		let frame = 0;
		const follow = (): void => {
			read();
			frame = view.requestAnimationFrame(follow);
		};
		frame = view.requestAnimationFrame(follow);
		return () => {
			view.cancelAnimationFrame(frame);
		};
	}, [read, standIn]);
	return standIn === null ? null : place;
}
