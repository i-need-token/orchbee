/**
 * The color of an icon: any color a person types or picks, kept as `#rrggbb` in small letters. It is
 * the color of the icon's letters or drawing itself, and of the light tile behind letters. Each theme
 * shows the nearest color that still reads there: the color as chosen wherever that reads, darker in
 * a light theme or lighter in a dark one where it would not.
 */

type Triple = readonly [number, number, number];

const HEX = /^#?(?:([\da-f]{3})|([\da-f]{6}))$/iu;

/**
 * The color a person typed, as `#rrggbb`: three or six hexadecimal digits, with or without the `#`.
 * Null where the text is no such color.
 */
export function parseNavigationIconColor(typed: string): string | null {
	const match = HEX.exec(typed.trim());
	if (match === null) return null;
	const [, short, long] = match;
	const digits = long ?? [...(short ?? '')].map((digit) => digit + digit).join('');
	return `#${digits.toLowerCase()}`;
}

/** The red, green and blue of a `#rrggbb` color, each from 0 to 1; black where it is none. */
function channels(color: string): Triple {
	const value = Number.parseInt(color.slice(1), 16);
	if (color.length !== 7 || Number.isNaN(value)) return [0, 0, 0];
	return [((value >> 16) & 0xff) / 255, ((value >> 8) & 0xff) / 255, (value & 0xff) / 255];
}

function hex([red, green, blue]: Triple): string {
	const digits = [red, green, blue]
		.map((channel) =>
			Math.round(Math.min(1, Math.max(0, channel)) * 255)
				.toString(16)
				.padStart(2, '0'),
		)
		.join('');
	return `#${digits}`;
}

/** A channel as light adds up, from the value a screen is given. */
function linear(channel: number): number {
	return channel <= 0.040_45 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function encoded(channel: number): number {
	return channel <= 0.003_130_8 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055;
}

/** How much light a color gives, from 0 for black to 1 for white, as contrast is counted. */
function luminance([red, green, blue]: Triple): number {
	return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

/** The contrast between two luminances, from 1 to 21. */
function contrast(one: number, other: number): number {
	return (Math.max(one, other) + 0.05) / (Math.min(one, other) + 0.05);
}

/** A color by lightness, green to red and blue to yellow, in the Oklab space, where equal steps look equal. */
function toOklab([red, green, blue]: Triple): Triple {
	const [r, g, b] = [linear(red), linear(green), linear(blue)];
	const l = Math.cbrt(0.412_221_470_8 * r + 0.536_332_536_3 * g + 0.051_445_992_9 * b);
	const m = Math.cbrt(0.211_903_498_2 * r + 0.680_699_545_1 * g + 0.107_396_956_6 * b);
	const s = Math.cbrt(0.088_302_461_9 * r + 0.281_718_837_6 * g + 0.629_978_700_5 * b);
	return [
		0.210_454_255_3 * l + 0.793_617_785 * m - 0.004_072_046_8 * s,
		1.977_998_495_1 * l - 2.428_592_205 * m + 0.450_593_709_9 * s,
		0.025_904_037_1 * l + 0.782_771_766_2 * m - 0.808_675_766 * s,
	];
}

/** The same color by lightness, colorfulness and hue in degrees. */
function toOklch(color: Triple): Triple {
	const [lightness, greenRed, blueYellow] = toOklab(color);
	const hue = (Math.atan2(blueYellow, greenRed) * 180) / Math.PI;
	return [lightness, Math.hypot(greenRed, blueYellow), (hue + 360) % 360];
}

/** How far apart two colors look: about 0.02 is the least a person tells. */
function difference(one: Triple, other: Triple): number {
	const [lightness, greenRed, blueYellow] = toOklab(one);
	const [otherLightness, otherGreenRed, otherBlueYellow] = toOklab(other);
	return Math.hypot(
		lightness - otherLightness,
		greenRed - otherGreenRed,
		blueYellow - otherBlueYellow,
	);
}

/** The light of each channel for a lightness, colorfulness and hue; outside 0 to 1 where no screen shows it. */
function oklchLight(lightness: number, chroma: number, hue: number): Triple {
	const greenRed = chroma * Math.cos((hue * Math.PI) / 180);
	const blueYellow = chroma * Math.sin((hue * Math.PI) / 180);
	const l = (lightness + 0.396_337_777_4 * greenRed + 0.215_803_757_3 * blueYellow) ** 3;
	const m = (lightness - 0.105_561_345_8 * greenRed - 0.063_854_172_8 * blueYellow) ** 3;
	const s = (lightness - 0.089_484_177_5 * greenRed - 1.291_485_548 * blueYellow) ** 3;
	return [
		4.076_741_662_1 * l - 3.307_711_591_3 * m + 0.230_969_929_2 * s,
		-1.268_438_004_6 * l + 2.609_757_401_1 * m - 0.341_319_396_5 * s,
		-0.004_196_086_3 * l - 0.703_418_614_7 * m + 1.707_614_701 * s,
	];
}

function shown(light: Triple): boolean {
	return light.every((channel) => channel >= -0.000_1 && channel <= 1.000_1);
}

/** The color of a lightness and hue that a screen shows, as colorful as asked or as it can be there. */
function fromOklch(lightness: number, chroma: number, hue: number): Triple {
	let light = oklchLight(lightness, chroma, hue);
	if (!shown(light)) {
		let none = 0;
		let all = chroma;
		for (let step = 0; step < 16; step += 1) {
			const middle = (none + all) / 2;
			if (shown(oklchLight(lightness, middle, hue))) none = middle;
			else all = middle;
		}
		light = oklchLight(lightness, none, hue);
	}
	const [red, green, blue] = light;
	return [encoded(Math.max(0, red)), encoded(Math.max(0, green)), encoded(Math.max(0, blue))];
}

/**
 * Between a color, which fails a test, and black or white, which pass it, the nearest color of its
 * hue that passes, as colorful as it can stay; the color itself where it passes.
 */
function nearest(color: string, darker: boolean, passes: (candidate: Triple) => boolean): string {
	const rgb = channels(color);
	if (passes(rgb)) return color;
	const [lightness, chroma, hue] = toOklch(rgb);
	let fails = lightness;
	let holds = darker ? 0 : 1;
	for (let step = 0; step < 16; step += 1) {
		const middle = (fails + holds) / 2;
		if (passes(fromOklch(middle, chroma, hue))) holds = middle;
		else fails = middle;
	}
	return hex(fromOklch(holds, chroma, hue));
}

/** What a screen shows where a color lies over a surface at a share: each channel's own mix. */
function over([red, green, blue]: Triple, share: number, surface: Triple): Triple {
	const [surfaceRed, surfaceGreen, surfaceBlue] = surface;
	const rest = 1 - share;
	return [
		red * share + surfaceRed * rest,
		green * share + surfaceGreen * rest,
		blue * share + surfaceBlue * rest,
	];
}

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
	hardest: channels('#eaeaea'),
	list: channels('#f3f1ed'),
	tileShare: 0.16,
};
const DARK: Ground = {
	darker: false,
	hardest: channels('#262626'),
	list: channels('#151515'),
	tileShare: 0.22,
};

/** The contrast a drawing needs against the surface behind it to be made out. */
const LEAST_DRAWING_CONTRAST = 3;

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
		const surface = luminance(hardest);
		return {
			color: nearest(
				color,
				darker,
				(candidate) => contrast(luminance(candidate), surface) >= LEAST_DRAWING_CONTRAST,
			),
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
 * The hues a color takes when no person named it, by itself or at random: from cyan through blue and
 * purple to pink. Green, yellow and red are the states of Agents in the list an icon stands in and
 * orange stands too near them, so only a person gives an icon one of those.
 */
const FIRST_HUE = 195;
const LAST_HUE = 350;

/** The light a color gives when it stands out from the light ground as much as from the dark one. */
const EVEN_LUMINANCE =
	Math.sqrt((luminance(LIGHT.hardest) + 0.05) * (luminance(DARK.hardest) + 0.05)) - 0.05;

/**
 * A color by the rules for one nobody named: neither glaring nor dull, and as clear on a light
 * ground as on a dark one. Its hue is one of those above and its chroma moderate; its lightness is
 * the one at which that hue gives the even amount of light, which differs from hue to hue. `hue` and
 * `tone` are shares from 0 to 1.
 */
function ruled(hue: number, tone: number): string {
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
	return ruled((hash % 1024) / 1024, ((hash >>> 10) % 8) / 8);
}

/** A color at random by the same rules, of another hue than the current one. */
export function randomNavigationIconColor(current: string | undefined): string {
	const [, , hue] = current === undefined ? [0, 0, -360] : toOklch(channels(current));
	for (let attempt = 0; attempt < 8; attempt += 1) {
		const share = Math.random();
		const next = FIRST_HUE + (LAST_HUE - FIRST_HUE) * share;
		if (Math.abs(next - hue) >= 30) return ruled(share, Math.random());
	}
	return ruled(Math.random(), Math.random());
}

/** A color as a color area shows it: its hue in degrees, and how saturated and how bright it is, from 0 to 1. */
export interface NavigationIconHsv {
	readonly hue: number;
	readonly saturation: number;
	readonly value: number;
}

export function navigationIconColorHsv(color: string): NavigationIconHsv {
	const [red, green, blue] = channels(color);
	const most = Math.max(red, green, blue);
	const spread = most - Math.min(red, green, blue);
	let hue = 0;
	if (spread > 0) {
		if (most === red) hue = ((green - blue) / spread + 6) % 6;
		else if (most === green) hue = (blue - red) / spread + 2;
		else hue = (red - green) / spread + 4;
	}
	return { hue: hue * 60, saturation: most === 0 ? 0 : spread / most, value: most };
}

export function navigationIconHsvColor({ hue, saturation, value }: NavigationIconHsv): string {
	const channel = (offset: number): number => {
		const place = (offset + hue / 60) % 6;
		return value - value * saturation * Math.max(0, Math.min(place, 4 - place, 1));
	};
	return hex([channel(5), channel(3), channel(1)]);
}
