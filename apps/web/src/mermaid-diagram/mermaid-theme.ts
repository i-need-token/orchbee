import type { MermaidTheme } from './mermaid-diagram-protocol';

/** The attributes of the document's root that choose its theme: polarity, named colors and type. */
const THEME_ATTRIBUTES = ['data-color-theme', 'data-system-fonts', 'data-theme'];
/** A canvas keeps its previous fill when it cannot parse a color, so this fill marks a failed parse. */
const UNPARSED_FILL = '#010203';
/** How much of a series color tints a part drawn under text. */
const SERIES_TINT = 0.24;
/** How much of the first series color is in a shape's fill, in that of a second kind, and in its outline. */
const FILL_TINT = 0.1;
const FILL_SECONDARY_TINT = 0.19;
const BORDER_TINT = 0.48;
/** Labels take the type of a message's text. */
const LABEL_TYPOGRAPHY = '--ob-sys-typography-body-md';
const FONT_FAMILY = '--ob-sys-font-family-sans';
/** The label size where the typography does not read as a size in pixels. */
const FALLBACK_FONT_SIZE = 14;
const FIRST_SERIES = '--ob-sys-color-data-1';
const SERIES = [
	FIRST_SERIES,
	...[2, 3, 4, 5].map((index) => `--ob-sys-color-data-${String(index)}`),
];
const LANES = [1, 2, 3, 4, 5].map((index) => `--ob-sys-color-git-graph-lane-${String(index)}`);

/** The theme last read, for the attributes it was read under. */
let reading: { readonly attributes: string; readonly theme: MermaidTheme } | null = null;
let painter: OffscreenCanvasRenderingContext2D | null = null;

function hexByte(value: number): string {
	return value.toString(16).padStart(2, '0');
}

/** A size in pixels, from a length in pixels or in the root's ems. */
function pixels(length: string, rootFontSize: number): number | null {
	const value = Number.parseFloat(length);
	if (!Number.isFinite(value)) return null;
	if (length.endsWith('rem')) return value * rootFontSize;
	return length.endsWith('px') ? value : null;
}

/**
 * Reads the document's tokens through a 1×1 canvas, which paints `oklch()` and `color-mix()` values
 * over the color of a diagram's frame and gives back their sRGB bytes; null before the tokens load.
 */
function readTheme(
	root: HTMLElement,
	context: OffscreenCanvasRenderingContext2D,
): MermaidTheme | null {
	const style = getComputedStyle(root);
	const parsed = (token: string): string | null => {
		const value = style.getPropertyValue(token).trim();
		context.fillStyle = UNPARSED_FILL;
		context.fillStyle = value;
		return value === '' || context.fillStyle === UNPARSED_FILL ? null : value;
	};
	const paint = (layers: readonly (readonly [string, number])[]): string => {
		context.clearRect(0, 0, 1, 1);
		for (const [fill, alpha] of layers) {
			context.globalAlpha = alpha;
			context.fillStyle = fill;
			context.fillRect(0, 0, 1, 1);
		}
		context.globalAlpha = 1;
		const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
		return `#${hexByte(red)}${hexByte(green)}${hexByte(blue)}`;
	};
	const canvas = parsed('--ob-sys-color-surface-canvas');
	const frame = parsed('--ob-sys-color-surface-raised');
	if (canvas === null || frame === null) return null;
	const dark = root.getAttribute('data-theme') === 'dark';
	const background = paint([
		[dark ? '#000000' : '#ffffff', 1],
		[canvas, 1],
		[frame, 1],
	]);
	// A token that does not parse paints nothing over the frame.
	const over = (token: string, alpha = 1): string =>
		paint([
			[background, 1],
			[parsed(token) ?? background, alpha],
		]);
	const probe = root.ownerDocument.createElement('span');
	probe.style.font = style.getPropertyValue(LABEL_TYPOGRAPHY);
	const values = {
		background,
		border: over(FIRST_SERIES, BORDER_TINT),
		borderSubtle: over('--ob-sys-color-border-default'),
		dark,
		fill: over(FIRST_SERIES, FILL_TINT),
		fillSecondary: over(FIRST_SERIES, FILL_SECONDARY_TINT),
		fillTertiary: over('--ob-sys-color-surface-subtle'),
		fontFamily: probe.style.fontFamily || style.getPropertyValue(FONT_FAMILY).trim(),
		fontSize: pixels(probe.style.fontSize, Number.parseFloat(style.fontSize)) ?? FALLBACK_FONT_SIZE,
		lanes: LANES.map((token) => over(token)),
		line: over('--ob-sys-color-text-muted'),
		series: SERIES.map((token) => over(token)),
		seriesFills: SERIES.map((token) => over(token, SERIES_TINT)),
		text: over('--ob-sys-color-text-primary'),
	};
	return { ...values, key: JSON.stringify(values) };
}

/**
 * The theme diagrams are drawn in now: the document's, read from its tokens; null where this page
 * cannot draw them, without a canvas off screen or a worker to draw in. The same theme comes back
 * until the root's theme attributes change.
 */
export function currentMermaidTheme(): MermaidTheme | null {
	if (typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') return null;
	const root = document.documentElement;
	const attributes = THEME_ATTRIBUTES.map((name) => root.getAttribute(name) ?? '').join('\n');
	if (reading?.attributes === attributes) return reading.theme;
	painter ??= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
	if (painter === null) return null;
	// A document whose tokens have not loaded yet is read again the next time.
	const theme = readTheme(root, painter);
	if (theme !== null) reading = { attributes, theme };
	return theme;
}

/** Hears of each change of the document's theme, as the person changes the appearance. */
export function subscribeMermaidTheme(listener: () => void): () => void {
	const observer = new MutationObserver(listener);
	observer.observe(document.documentElement, { attributeFilter: THEME_ATTRIBUTES });
	return () => observer.disconnect();
}
