import { useEffect, type RefObject } from 'react';

/** A length the renderer set in its canvas's own style, in CSS pixels; none counts as 0. */
function styledPixels(value: string): number {
	const pixels = Number.parseFloat(value);
	return Number.isFinite(pixels) ? pixels : 0;
}

/**
 * Reports, each time the terminal in `screen` lays its rows out, how much of its height they leave
 * over: the strip below the last whole row, which its renderer's canvas, as tall as the rows, leaves
 * empty.
 */
export function useSpareBlockSize(
	screen: RefObject<HTMLElement | null>,
	report: ((blockSize: number) => void) | undefined,
): void {
	useEffect(() => {
		const element = screen.current;
		if (element === null || report === undefined) return;
		let canvas: HTMLCanvasElement | null = null;
		// The height the canvas's surface holds for it, as layout has it, to the fraction of a pixel.
		let room: number | null = null;
		const measure = (): void => {
			if (canvas === null || room === null || canvas.style.height === '') return;
			const rows =
				styledPixels(canvas.style.height) +
				styledPixels(canvas.style.marginTop) +
				styledPixels(canvas.style.marginBottom);
			report(Math.max(0, room - rows));
		};
		const sizes = new ResizeObserver((entries) => {
			for (const entry of entries) {
				if (entry.target !== canvas?.parentElement) continue;
				room = entry.contentBoxSize[0]?.blockSize ?? null;
			}
			measure();
		});
		// The renderer makes its canvas once it starts, and sizes it to the rows each time they change.
		const find = (): void => {
			const found = element.querySelector('canvas');
			if (found === canvas) return;
			sizes.disconnect();
			canvas = found;
			room = null;
			if (canvas === null) return;
			sizes.observe(canvas);
			if (canvas.parentElement !== null) sizes.observe(canvas.parentElement);
		};
		const children = new MutationObserver(find);
		children.observe(element, { childList: true, subtree: true });
		find();
		return () => {
			children.disconnect();
			sizes.disconnect();
		};
	}, [report, screen]);
}
