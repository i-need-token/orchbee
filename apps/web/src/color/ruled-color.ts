import { channels, fromOklch, hex, luminance, toOklch } from '@orchbee/design-tokens/color-math';

import { DARK_SURFACE, LIGHT_SURFACE } from './readable-color';

/**
 * The hues a color takes when no person named it, by itself or at random: from cyan through blue and
 * purple to pink. Green, yellow and red are the states of Agents in the lists these colors stand in and
 * orange stands too near them, so only a person chooses one of those.
 */
const FIRST_HUE = 195;
const LAST_HUE = 350;

/** The light a color gives when it stands out from the light ground as much as from the dark one. */
const EVEN_LUMINANCE =
	Math.sqrt((luminance(LIGHT_SURFACE) + 0.05) * (luminance(DARK_SURFACE) + 0.05)) - 0.05;

/**
 * A color by the rules for one nobody named: neither glaring nor dull, and as clear on a light
 * ground as on a dark one. Its hue is one of those above and its chroma moderate; its lightness is
 * the one at which that hue gives the even amount of light, which differs from hue to hue. `hue` and
 * `tone` are shares from 0 to 1.
 */
export function ruledColor(hue: number, tone: number): string {
	const angle = FIRST_HUE + (LAST_HUE - FIRST_HUE) * hue;
	const chroma = 0.14 + 0.04 * tone;
	// Lightness and the light given rise together, so halving the range finds the lightness.
	let low = 0.3;
	let high = 0.9;
	for (let step = 0; step < 16; step += 1) {
		const middle = (low + high) / 2;
		if (luminance(fromOklch(middle, chroma, angle)) < EVEN_LUMINANCE) low = middle;
		else high = middle;
	}
	return hex(fromOklch((low + high) / 2, chroma, angle));
}

/** A color at random by the same rules, of another hue than the current one. */
export function randomColor(current: string | undefined): string {
	const [, , hue] = current === undefined ? [0, 0, -360] : toOklch(channels(current));
	for (let attempt = 0; attempt < 8; attempt += 1) {
		const share = Math.random();
		const next = FIRST_HUE + (LAST_HUE - FIRST_HUE) * share;
		if (Math.abs(next - hue) >= 30) return ruledColor(share, Math.random());
	}
	return ruledColor(Math.random(), Math.random());
}
