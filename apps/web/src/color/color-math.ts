/**
 * The color math shared by icons and machines. A color is `#rrggbb` in small letters, and a triple
 * is its red, green and blue, each from 0 to 1.
 */

export type Triple = readonly [number, number, number];

const HEX = /^#?(?:([\da-f]{3})|([\da-f]{6}))$/iu;

/**
 * The color a person typed, as `#rrggbb`: three or six hexadecimal digits, with or without the `#`.
 * Null where the text is no such color.
 */
export function parseColor(typed: string): string | null {
	const match = HEX.exec(typed.trim());
	if (match === null) return null;
	const [, short, long] = match;
	const digits = long ?? [...(short ?? '')].map((digit) => digit + digit).join('');
	return `#${digits.toLowerCase()}`;
}

/** The red, green and blue of a `#rrggbb` color, each from 0 to 1; black where it is none. */
export function channels(color: string): Triple {
	const value = Number.parseInt(color.slice(1), 16);
	if (color.length !== 7 || Number.isNaN(value)) return [0, 0, 0];
	return [((value >> 16) & 0xff) / 255, ((value >> 8) & 0xff) / 255, (value & 0xff) / 255];
}

export function hex([red, green, blue]: Triple): string {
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
export function luminance([red, green, blue]: Triple): number {
	return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

/** The contrast between two luminances, from 1 to 21. */
export function contrast(one: number, other: number): number {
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
export function toOklch(color: Triple): Triple {
	const [lightness, greenRed, blueYellow] = toOklab(color);
	const hue = (Math.atan2(blueYellow, greenRed) * 180) / Math.PI;
	return [lightness, Math.hypot(greenRed, blueYellow), (hue + 360) % 360];
}

/** How far apart two colors look: about 0.02 is the least a person tells. */
export function difference(one: Triple, other: Triple): number {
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
export function fromOklch(lightness: number, chroma: number, hue: number): Triple {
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
export function nearest(
	color: string,
	darker: boolean,
	passes: (candidate: Triple) => boolean,
): string {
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
export function over([red, green, blue]: Triple, share: number, surface: Triple): Triple {
	const [surfaceRed, surfaceGreen, surfaceBlue] = surface;
	const rest = 1 - share;
	return [
		red * share + surfaceRed * rest,
		green * share + surfaceGreen * rest,
		blue * share + surfaceBlue * rest,
	];
}
