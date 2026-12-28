/**
 * The color of an icon: any color a person types or picks, kept as `#rrggbb` in small letters. It is
 * the color of the icon's letters or drawing itself, and of the light tile behind letters. Each theme
 * shows the nearest color that still reads there: the color as chosen wherever that reads, darker in
 * a light theme or lighter in a dark one where it would not.
 */

import {
	channels,
	contrast,
	difference,
	luminance,
	nearest,
	over,
	type Triple,
} from '@orchbee/design-tokens/color-math';

import { DARK_SURFACE, LIGHT_SURFACE, readableColor, ruledColor } from '../color';

/** What an icon's colors are settled against in a light or in a dark theme. */
interface Ground {
	/** Whether a color that does not read moves toward black, as it does on a light ground. */
	readonly darker: boolean;
	/** The surface under the pointer, the hardest to read on of those a list puts behind an icon. */
	readonly hardest: Triple;
	/** The surface most of a list lies on, where a tile has to be seen. */
	readonly list: Triple;
	/** The share of the icon's color in the tile behind its letters; a dark ground swallows more. */
	readonly tileShare: number;
}

const LIGHT: Ground = {
	darker: true,
	hardest: LIGHT_SURFACE,
	list: channels('#f3f1ed'),
	tileShare: 0.16,
};
const DARK: Ground = {
	darker: false,
	hardest: DARK_SURFACE,
	list: channels('#151515'),
	tileShare: 0.22,
};

/** The contrast letters need against the tile behind them to be read. */
const LEAST_LETTER_CONTRAST = 4.5;

/** How far a tile has to stand from the surface around it to be seen as one. */
const LEAST_TILE_DIFFERENCE = 0.045;

/** A color let through at a share, as a stylesheet takes it. */
function thin(color: string, share: number): string {
	return (
		color +
		Math.round(share * 255)
			.toString(16)
			.padStart(2, '0')
	);
}

/** What one theme shows of an icon's color. */
interface Shown {
	readonly color: string;
	readonly tile: string | undefined;
}

function shownOn(ground: Ground, color: string, lettered: boolean): Shown {
	const { darker, hardest, list, tileShare } = ground;
	if (!lettered) {
		return {
			color: readableColor(color, hardest, darker),
			tile: undefined,
		};
	}
	// The tile is the color as chosen wherever that shows on the list: only one as light as a light
	// ground, or as dark as a dark one, gives way.
	const tile = nearest(
		color,
		darker,
		(candidate) => difference(over(candidate, tileShare, list), list) >= LEAST_TILE_DIFFERENCE,
	);
	const behind = luminance(over(channels(tile), tileShare, hardest));
	return {
		color: nearest(
			color,
			darker,
			(candidate) => contrast(luminance(candidate), behind) >= LEAST_LETTER_CONTRAST,
		),
		tile: thin(tile, tileShare),
	};
}

/** An icon's colors as each theme shows them. */
export interface NavigationIconColors {
	readonly onDark: string;
	readonly onLight: string;
	/** The tile behind letters, which lets the surface behind it through; a drawing has none. */
	readonly tileOnDark: string | undefined;
	readonly tileOnLight: string | undefined;
}

const SETTLED = new Map<string, NavigationIconColors>();

/**
 * An icon's colors as a light and as a dark theme show them. A drawing stands on the surface itself
 * and takes the color as chosen where that is made out there. Letters stand on a tile, a thin layer
 * of the color, and take the color as chosen where it reads on that tile. Either takes the nearest
 * color that does where the chosen one would not.
 */
export function navigationIconColors(color: string, lettered: boolean): NavigationIconColors {
	const key = lettered ? `${color}+` : color;
	let settled = SETTLED.get(key);
	if (settled === undefined) {
		const dark = shownOn(DARK, color, lettered);
		const light = shownOn(LIGHT, color, lettered);
		settled = {
			onDark: dark.color,
			onLight: light.color,
			tileOnDark: dark.tile,
			tileOnLight: light.tile,
		};
		// A person who drags through colors leaves many behind; the icons of a list are few.
		if (SETTLED.size > 512) SETTLED.clear();
		SETTLED.set(key, settled);
	}
	return settled;
}

/**
 * The color an icon has until a person chooses one: the same for one identifier in every Client, so
 * nothing needs to be kept for it.
 */
export function automaticNavigationIconColor(id: string): string {
	// FNV-1a over the identifier's UTF-16 units: short, stable and well spread.
	let hash = 0x81_1c_9d_c5;
	for (let index = 0; index < id.length; index += 1) {
		hash = Math.imul(hash ^ id.charCodeAt(index), 0x01_00_01_93);
	}
	hash >>>= 0;
	return ruledColor((hash % 1024) / 1024, ((hash >>> 10) % 8) / 8);
}
