import * as React from 'react';

import { useElementSize } from '../../../hooks/useElementSize';
import { PICTURE, type PictureInks } from '../utils/picture-frame';

/**
 * Has `draw` fill the canvas in the size it is seen in, in the colors of the theme around it. `inks`
 * holds an element for the ground and the words, whose children stand for the quiet words, the line,
 * the edge of the product's mark and the share of what is scarce, and then for the gauges of each
 * Agent and the parts of the chart, each of which names its own.
 */
export function usePictureCanvas(draw: (canvas: HTMLCanvasElement, inks: PictureInks) => void): {
	readonly canvas: React.RefObject<HTMLCanvasElement | null>;
	readonly frame: React.RefObject<HTMLDivElement | null>;
	readonly inks: React.RefObject<HTMLDivElement | null>;
	/** The width of the canvas in the pixels of the screen. */
	readonly width: number;
	/** The picture in the size it is shared in. */
	readonly full: () => HTMLCanvasElement | null;
} {
	const canvas = React.useRef<HTMLCanvasElement>(null);
	const frame = React.useRef<HTMLDivElement>(null);
	const inks = React.useRef<HTMLDivElement>(null);
	const width = Math.round(useElementSize(frame).width * window.devicePixelRatio);
	// Every change of what the page shows changes the picture, and the theme is not a value of React's.
	React.useLayoutEffect(() => {
		if (canvas.current === null || inks.current === null || width === 0) return;
		draw(canvas.current, inksOf(inks.current));
	});
	const full = (): HTMLCanvasElement | null => {
		if (inks.current === null) return null;
		const drawn = document.createElement('canvas');
		drawn.width = PICTURE.width * PICTURE.scale;
		drawn.height = PICTURE.height * PICTURE.scale;
		draw(drawn, inksOf(inks.current));
		return drawn;
	};
	return { canvas, frame, full, inks, width };
}

function inksOf(element: HTMLElement): PictureInks {
	const [words, line, edge, scarce] = [...element.children].map((child) => getComputedStyle(child));
	const gauges = [...element.querySelectorAll('[data-gauge-of]')].map((gauge) => {
		const tones = [...gauge.children].map(
			(tone) => [tone.getAttribute('data-limit-tone') ?? '', getComputedStyle(tone).color] as const,
		);
		return [gauge.getAttribute('data-gauge-of') ?? '', new Map(tones)] as const;
	});
	const parts = [...element.querySelectorAll('[data-part]')].map(
		(part) => [part.getAttribute('data-part') ?? '', getComputedStyle(part).fill] as const,
	);
	const { backgroundColor, color, fontFamily } = getComputedStyle(element);
	return {
		edge: edge?.color ?? color,
		font: fontFamily,
		gauges: new Map(gauges),
		ground: backgroundColor,
		line: line?.color ?? color,
		muted: words?.color ?? color,
		parts: new Map(parts),
		scarce: scarce?.color ?? color,
		text: color,
	};
}
