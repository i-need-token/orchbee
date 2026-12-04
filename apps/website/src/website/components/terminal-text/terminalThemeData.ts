import {
	orchbeeTerminalColorTheme,
	terminalColorThemeAnsi,
	type TerminalColorTheme,
} from '@orchbee/terminal';

// Build time only: the page carries a theme as data, and applyTerminalTheme applies it in the
// browser. Activations never import this module, which would put the product's terminal package
// into the published script (the page generator's script budget fails such a build).

// The roles a theme file does not name are mixed from its foreground into its background, with
// shares that reproduce the default tokens from Orchbee Dark exactly: dimmed text, the input
// row's band, and the terminal interface's roles, its secondary and muted text, its lines (the
// dividers, the outer frame and the guide), its selected row and its idle glyph. Bold text moves
// the foreground away from the background, toward white on a dark theme and black on a light one.
// The terminal interface's chrome, the surface of its sidebar and Tab strip, follows the product's
// own rule; its focus and success colors take the theme's blue and green, the bright ones on a
// dark theme, where the product raises them for contrast as the default tokens show.
const DIM_SHARE = 0.57;
const INPUT_SHARE = 0.065;
const SECONDARY_SHARE = 0.874;
const MUTED_SHARE = 0.676;
const LINE_SHARE = 0.126;
const FRAME_SHARE = 0.181;
const GUIDE_SHARE = 0.055;
const ROW_SELECTION_SHARE = 0.06;
const IDLE_SHARE = 0.318;
const BOLD_SHARE = 0.7;
const WHITE = 0xff_ff_ff;
const BLACK = 0x00_00_00;

function channel(color: number, shift: number): number {
	return (color >> shift) & 0xff;
}

/** `share` of the way from `from` to `to`, per channel in sRGB. */
function mix(from: number, to: number, share: number): number {
	let mixed = 0;
	for (const shift of [16, 8, 0]) {
		const start = channel(from, shift);
		mixed |= Math.round(start + (channel(to, shift) - start) * share) << shift;
	}
	return mixed;
}

// The product's theme crate steps a surface's lightness in OKLab; these port its conversions, so a
// derived chrome matches the product's to the 8-bit value.
interface Oklab {
	readonly l: number;
	readonly a: number;
	readonly b: number;
}

function clamp(value: number): number {
	return Math.min(Math.max(value, 0), 1);
}

function toOklab(color: number): Oklab {
	const linear = (shift: number): number => {
		const encoded = channel(color, shift) / 255;
		return encoded <= 0.040_45 ? encoded / 12.92 : ((encoded + 0.055) / 1.055) ** 2.4;
	};
	const [red, green, blue] = [linear(16), linear(8), linear(0)];
	const l = Math.cbrt(0.412_221_470_8 * red + 0.536_332_536_3 * green + 0.051_445_992_9 * blue);
	const m = Math.cbrt(0.211_903_498_2 * red + 0.680_699_545_1 * green + 0.107_396_956_6 * blue);
	const s = Math.cbrt(0.088_302_461_9 * red + 0.281_718_837_6 * green + 0.629_978_700_5 * blue);
	const lightness = 0.210_454_255_3 * l + 0.793_617_785 * m - 0.004_072_046_8 * s;
	// A gray keeps no hue, so stepping its lightness keeps it gray.
	if (channel(color, 16) === channel(color, 8) && channel(color, 8) === channel(color, 0))
		return { l: lightness, a: 0, b: 0 };
	return {
		l: lightness,
		a: 1.977_998_495_1 * l - 2.428_592_205 * m + 0.450_593_709_9 * s,
		b: 0.025_904_037_1 * l + 0.782_771_766_2 * m - 0.808_675_766 * s,
	};
}

/** The nearest 8-bit color to `color`, each channel clipped into the sRGB gamut. */
function fromOklab({ l, a, b }: Oklab): number {
	const long = (l + 0.396_337_777_4 * a + 0.215_803_757_3 * b) ** 3;
	const medium = (l - 0.105_561_345_8 * a - 0.063_854_172_8 * b) ** 3;
	const short = (l - 0.089_484_177_5 * a - 1.291_485_548 * b) ** 3;
	const linear = [
		4.076_741_662_1 * long - 3.307_711_591_3 * medium + 0.230_969_929_2 * short,
		-1.268_438_004_6 * long + 2.609_757_401_1 * medium - 0.341_319_396_5 * short,
		-0.004_196_086_3 * long - 0.703_418_614_7 * medium + 1.707_614_701 * short,
	];
	let color = 0;
	for (const [index, light] of linear.entries()) {
		const value = clamp(light);
		const encoded = value <= 0.003_130_8 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;
		color |= Math.round(clamp(encoded) * 255) << (16 - 8 * index);
	}
	return color;
}

/**
 * The product's chrome under `theme`: a step of OKLab lightness below the background, except that a
 * near-black dark background, with no darker step left, lifts instead.
 */
function chrome({ background, polarity }: TerminalColorTheme): number {
	const color = toOklab(background);
	let step = -0.02;
	if (polarity === 'dark') step = color.l < 0.16 ? 0.03 : -0.025;
	return fromOklab({ ...color, l: clamp(color.l + step) });
}

function hex(color: number): string {
	return `#${color.toString(16).padStart(6, '0')}`;
}

function palette(theme: TerminalColorTheme): string {
	const { background, foreground } = theme;
	const colors = new Map<string, number>([
		['background', background],
		['foreground', foreground],
		['cursor', theme.cursor],
		['selection-background', theme.selectionBackground],
		['selection-foreground', theme.selectionForeground],
		['bold', mix(foreground, theme.polarity === 'dark' ? WHITE : BLACK, BOLD_SHARE)],
		['dim', mix(background, foreground, DIM_SHARE)],
		['input', mix(background, foreground, INPUT_SHARE)],
		['chrome', chrome(theme)],
		['secondary', mix(background, foreground, SECONDARY_SHARE)],
		['muted', mix(background, foreground, MUTED_SHARE)],
		['line', mix(background, foreground, LINE_SHARE)],
		['frame', mix(background, foreground, FRAME_SHARE)],
		['guide', mix(background, foreground, GUIDE_SHARE)],
		['row-selection', mix(background, foreground, ROW_SELECTION_SHARE)],
		['idle', mix(background, foreground, IDLE_SHARE)],
	]);
	const ansi = terminalColorThemeAnsi(theme);
	for (const [index, color] of ansi.entries()) colors.set(`ansi-${index}`, color);
	const bright = theme.polarity === 'dark' ? 8 : 0;
	colors.set('focus', ansi[4 + bright] ?? foreground);
	colors.set('success', ansi[2 + bright] ?? foreground);
	return [...colors].map(([name, color]) => `${name}:${hex(color)}`).join(';');
}

/**
 * The page data of one theme: write `polarity` as the element's `data-terminal-theme` and `colors`
 * as its `data-terminal-colors`, and applyTerminalTheme reads them from that element.
 */
export interface TerminalThemeData {
	readonly polarity: TerminalColorTheme['polarity'];
	readonly colors: string;
}

/**
 * The page data of `theme`, one of the product's `terminalColorThemes`. The default theme, Orchbee
 * Dark, carries no colors, because the stylesheet already holds them.
 */
export function terminalThemeData(theme: TerminalColorTheme): TerminalThemeData {
	const isDefault = theme.id === orchbeeTerminalColorTheme('dark').id;
	return { polarity: theme.polarity, colors: isDefault ? '' : palette(theme) };
}
