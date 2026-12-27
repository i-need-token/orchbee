import { useLayoutEffect, useState, type RefObject } from 'react';

/** What a letter takes, in pixels, where nothing can measure it. */
const LETTER = 6;

/** Measures text in a font, each one once. */
function widthsIn(font: string): (text: string) => number {
	const context = document.createElement('canvas').getContext('2d');
	if (context !== null) context.font = font;
	const known = new Map<string, number>();
	return (text) => {
		const before = known.get(text);
		if (before !== undefined) return before;
		const width = Math.ceil(context?.measureText(text).width ?? text.length * LETTER);
		known.set(text, width);
		return width;
	};
}

/**
 * How wide a text is in the font an element has, in pixels; null before the element is there. An
 * element that comes and goes while its owner stays is asked each time it comes, which `drawn` tells.
 */
export function useTextWidth(
	reference: RefObject<HTMLElement | null>,
	drawn = true,
): ((text: string) => number) | null {
	const [measure, setMeasure] = useState<((text: string) => number) | null>(null);
	useLayoutEffect(() => {
		const element = reference.current;
		if (!drawn || element === null) return;
		const widths = widthsIn(getComputedStyle(element).font);
		setMeasure(() => widths);
	}, [drawn, reference]);
	return measure;
}
