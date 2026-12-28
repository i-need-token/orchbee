import { channels, contrast, luminance, nearest, over, toOklch, type Triple } from '../color-math';

/** The tokens that follow the theme color; every other color of a theme stays as it is. */
export const ACCENT_COLOR_TOKENS = [
	'--ob-sys-color-action-primary',
	'--ob-sys-color-action-primary-hover',
	'--ob-sys-color-action-primary-pressed',
	'--ob-sys-color-action-primary-text',
	'--ob-sys-color-border-focus',
	'--ob-sys-color-border-selected',
	'--ob-sys-color-status-unread',
	'--ob-sys-color-text-link',
	'--ob-sys-color-text-link-focus',
	'--ob-sys-color-text-link-hover',
	'--ob-sys-color-text-link-pressed',
] as const;

type AccentColorTokens = Readonly<Record<(typeof ACCENT_COLOR_TOKENS)[number], string>>;

/** What the color is settled against: a theme's polarity and what its window paints, as `0xRRGGBB`. */
interface AccentColorTheme {
	readonly polarity: 'dark' | 'light';
	readonly window: {
		/** What the panels lie on. */
		readonly ground: number;
		readonly panel: number;
		/** The current row of a list, menus and dialogs. */
		readonly raised: number;
		/** The color of body text. */
		readonly ink: number;
		/** Each further color a part of the window lies on. */
		readonly others?: readonly number[];
	};
}

const WHITE = '#ffffff';
/** The contrast that makes out a line or a fill, and the one that reads words. */
const SEEN = 3;
const READ = 4.5;
/** The strongest wash of the ink a row wears; a focus ring and a link are drawn over it too. */
const ROW_WASH = 0.14;
/** A color with less than this has no hue left to keep. */
const LEAST_CHROMA = 0.02;
/** The most lightness a fill gives up for a white label, as the crate's resolver allows an accent. */
const WHITE_LABEL_STEP = 0.1;

function hex(packed: number): string {
	return `#${packed.toString(16).padStart(6, '0')}`;
}

/** Whether a color, in the eight bits a screen is given, stands out from every one of the surfaces. */
function holds(color: Triple, surfaces: readonly Triple[], least: number): boolean {
	const [red, green, blue] = color;
	const light = luminance([
		Math.round(red * 255) / 255,
		Math.round(green * 255) / 255,
		Math.round(blue * 255) / 255,
	]);
	return surfaces.every((surface) => contrast(light, luminance(surface)) >= least);
}

function lightness(color: string): number {
	return toOklch(channels(color))[0];
}

/**
 * The tokens that follow the theme color, for a color a person chose over a theme. The color stays as
 * chosen wherever it is made out as a line and a fill, and read as words; elsewhere only its
 * lightness moves, as far as it has to. A gray that a theme would swallow becomes that theme's ink, so
 * black on a light theme is white on a dark one. A fill takes a white label where a tone little deeper
 * carries one, and dark words where none does.
 *
 * `crates/color-themes` fills an action by the same rules with the accent a theme brings along.
 */
export function accentColorTokens(
	color: string,
	{ polarity, window }: AccentColorTheme,
): AccentColorTokens {
	const dark = polarity === 'dark';
	const ink = hex(window.ink);
	const places = [window.ground, window.panel, window.raised, ...(window.others ?? [])].map(
		(place) => channels(hex(place)),
	);
	const surfaces = [...places, ...places.map((place) => over(channels(ink), ROW_WASH, place))];
	const gray = toOklch(channels(color))[1] < LEAST_CHROMA;
	const chosen = gray && !holds(channels(color), places, SEEN) ? ink : color;
	const line = nearest(chosen, !dark, (tone) => holds(tone, surfaces, SEEN));
	const link = nearest(chosen, !dark, (tone) => holds(tone, surfaces, READ));

	const plain = nearest(chosen, !dark, (tone) => holds(tone, places, SEEN));
	const deeper = nearest(plain, true, (tone) => holds(tone, [channels(WHITE)], READ));
	const white =
		lightness(plain) - lightness(deeper) <= WHITE_LABEL_STEP &&
		holds(channels(deeper), places, SEEN);
	const darkLabel = dark ? hex(window.ground) : ink;
	const label = white ? WHITE : darkLabel;
	const fill = white
		? deeper
		: nearest(plain, false, (tone) => holds(tone, [channels(label)], READ));

	// A fill moves away from its label and words away from the surface, by the shares the themes use.
	const pointed = (share: number): string =>
		`color-mix(in oklab, ${fill} ${String(share)}%, ${white ? 'black' : 'white'})`;
	const stronger = (share: number): string =>
		`color-mix(in oklab, ${link} ${String(share)}%, ${dark ? 'white' : 'black'})`;
	return {
		'--ob-sys-color-action-primary': fill,
		'--ob-sys-color-action-primary-hover': pointed(91),
		'--ob-sys-color-action-primary-pressed': pointed(82),
		'--ob-sys-color-action-primary-text': label,
		'--ob-sys-color-border-focus': line,
		'--ob-sys-color-border-selected': line,
		'--ob-sys-color-status-unread': line,
		'--ob-sys-color-text-link': link,
		'--ob-sys-color-text-link-focus': stronger(85),
		'--ob-sys-color-text-link-hover': stronger(85),
		'--ob-sys-color-text-link-pressed': stronger(dark ? 70 : 72),
	};
}
