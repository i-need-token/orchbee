import {
	channels,
	contrast,
	luminance,
	nearest,
	type Triple,
} from '@orchbee/design-tokens/color-math';

/**
 * The surface under the pointer in a light and in a dark theme, the hardest to read on of those a
 * list puts behind a color.
 */
export const LIGHT_SURFACE: Triple = channels('#eaeaea');
export const DARK_SURFACE: Triple = channels('#262626');

/** The contrast a drawing and small text need against the surface behind them to be made out. */
const LEAST_CONTRAST = { drawing: 3, text: 4.5 };

/**
 * The color as chosen where what it draws is made out on that surface, and otherwise the nearest
 * color of its hue that is: darker on a light surface, lighter on a dark one.
 */
export function readableColor(
	color: string,
	surface: Triple,
	darker: boolean,
	drawn: keyof typeof LEAST_CONTRAST = 'drawing',
): string {
	const behind = luminance(surface);
	return nearest(
		color,
		darker,
		(candidate) => contrast(luminance(candidate), behind) >= LEAST_CONTRAST[drawn],
	);
}
