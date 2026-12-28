import { DustPainter } from './DustPainter';

/** How long to wait before asking again whether the programs have compiled. */
const ASK_AGAIN_MS = 80;
/** The size of a drawing that has everything a change has. */
const SMALL = 32;

const prepared = new WeakSet<Window>();

/**
 * Has the browser compile what draws the dust while nothing waits for it, once per window. It keeps
 * what it compiled for the changes to come, the first of which would stand still for a moment else.
 */
export function prepareDust(document: Document): void {
	const view = document.defaultView;
	if (view === null || prepared.has(view) || typeof view.requestIdleCallback !== 'function') return;
	prepared.add(view);
	view.requestIdleCallback(() => {
		const painter = DustPainter.begin(document);
		if (painter === null) return;
		const finish = (): void => {
			if (!painter.settled) {
				view.setTimeout(finish, ASK_AGAIN_MS);
				return;
			}
			// Some of it is made only as it first draws.
			const box = { height: SMALL, left: 0, top: 0, width: SMALL };
			const scene = { deviceHeight: SMALL, deviceWidth: SMALL, pixelRatio: 1 };
			if (painter.setScene({ ...scene, accent: [0, 0, 1], origin: box, to: 'conversation' })) {
				const picture = document.createElement('canvas');
				picture.width = SMALL;
				picture.height = SMALL;
				picture.getContext('2d')?.fillRect(0, 0, SMALL, SMALL);
				painter.setGrounds([1, 1, 1], [1, 1, 1]);
				painter.setPicture(picture, box, { height: 16, width: 8 });
				painter.setLines([box]);
				painter.draw(100);
			}
			painter.dispose();
		};
		finish();
	});
}
