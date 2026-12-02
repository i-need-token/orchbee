/**
 * Runs `work` once `rest` ms have passed and the page has then drawn its next frame, as a task of
 * its own, which input that came meanwhile goes before. Returns a function that cancels work that
 * has not run.
 */
export function afterNextFrame(work: () => void, rest = 0): () => void {
	let frame: number | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const waitForFrame = (): void => {
		frame = requestAnimationFrame(() => {
			timer = setTimeout(work, 0);
		});
	};
	if (rest > 0) timer = setTimeout(waitForFrame, rest);
	else waitForFrame();
	return () => {
		if (frame !== undefined) cancelAnimationFrame(frame);
		clearTimeout(timer);
	};
}
