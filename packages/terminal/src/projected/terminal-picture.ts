/** What a terminal has just drawn on its canvas. */
export interface TerminalPicture {
	/** The size of a cell in CSS pixels. */
	readonly cellHeight: number;
	readonly cellWidth: number;
	/** Whether the terminal has drawn nothing else since. */
	readonly isCurrent: () => boolean;
}

const terminals = new WeakMap<HTMLCanvasElement, () => TerminalPicture | null>();

/** Names what draws the picture of the terminal that shows on a canvas. */
export function offerTerminalPicture(
	canvas: HTMLCanvasElement,
	draw: () => TerminalPicture | null,
): void {
	terminals.set(canvas, draw);
}

/**
 * Has the terminal that shows on a canvas draw what it shows once more, so that the canvas gives its
 * picture until the running task ends: a WebGPU canvas reads as empty once its frame was presented.
 * Null where no terminal shows on the canvas, or one that has nothing to show yet.
 */
export function drawTerminalPicture(canvas: HTMLCanvasElement): TerminalPicture | null {
	return terminals.get(canvas)?.() ?? null;
}
