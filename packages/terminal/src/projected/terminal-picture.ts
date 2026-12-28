const terminals = new WeakMap<HTMLCanvasElement, () => boolean>();

/** Names what draws the picture of the terminal that shows on a canvas. */
export function offerTerminalPicture(canvas: HTMLCanvasElement, draw: () => boolean): void {
	terminals.set(canvas, draw);
}

/**
 * Has the terminal that shows on a canvas draw what it shows once more, so that the canvas gives its
 * picture until the running task ends: a WebGPU canvas reads as empty once its frame was presented.
 * False where no terminal shows on the canvas, or one that has nothing to show yet.
 */
export function drawTerminalPicture(canvas: HTMLCanvasElement): boolean {
	return terminals.get(canvas)?.() ?? false;
}
