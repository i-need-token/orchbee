import { SheetFall } from './SheetFall';
import { SheetPainter } from './SheetPainter';

/** How long to wait before asking again whether the programs have compiled. */
const ASK_AGAIN_MS = 80;
/** The size of a sheet that has everything a change has. */
const SMALL = 32;

const prepared = new WeakSet<Window>();

/**
 * Has the browser compile what moves and draws the sheet while nothing waits for it, once per window.
 * It keeps what it compiled for the changes to come, the first of which would stand still for a
 * moment else.
 */
export function prepareSheet(document: Document): void {
	const view = document.defaultView;
	if (view === null || prepared.has(view) || typeof view.requestIdleCallback !== 'function') return;
	prepared.add(view);
	view.requestIdleCallback(() => {
		const painter = SheetPainter.begin(document, view.devicePixelRatio);
		if (painter === null) return;
		const finish = (): void => {
			if (!painter.settled) {
				view.setTimeout(finish, ASK_AGAIN_MS);
				return;
			}
			// Some of it is made only as it first draws.
			const scene = { deviceHeight: SMALL, deviceWidth: SMALL, pixelRatio: 1 };
			if (painter.setScene({ ...scene, ground: [1, 1, 1] })) {
				const { columns, rows } = new SheetFall(SMALL, SMALL, SMALL);
				painter.draw(new Float32Array(columns * rows * 3), columns, rows);
			}
			painter.dispose();
		};
		finish();
	});
}
