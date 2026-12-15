/** Whether drags run in a document, for surfaces that float over the places a drag drops on. */
interface RunningPointerDrags {
	/** Counts a drag as running until the returned function first runs. */
	readonly hold: () => () => void;
	/** Whether a drag runs. */
	readonly runs: () => boolean;
	/** Hears the first drag start and the last one end, until the returned function runs. */
	readonly subscribe: (listener: () => void) => () => void;
}

const documents = new WeakMap<Document, RunningPointerDrags>();

/**
 * The drags that run in `ownerDocument`: each `PointerDragCarrier` from its start to its drop or
 * cancel, and a drag that draws its own image, as a Panel's does, while it runs; files dragged in
 * from outside do not count. A surface that floats over the places a drag drops on, such as a
 * picture in picture, reads it through `useSyncExternalStore` and lets the drag through to them
 * meanwhile.
 */
export function runningPointerDrags(ownerDocument: Document): RunningPointerDrags {
	const known = documents.get(ownerDocument);
	if (known !== undefined) return known;
	let count = 0;
	const listeners = new Set<() => void>();
	const tell = () => {
		for (const listener of listeners) listener();
	};
	const drags: RunningPointerDrags = {
		hold: () => {
			count += 1;
			if (count === 1) tell();
			let held = true;
			return () => {
				if (!held) return;
				held = false;
				count -= 1;
				if (count === 0) tell();
			};
		},
		runs: () => count > 0,
		subscribe: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
	};
	documents.set(ownerDocument, drags);
	return drags;
}
