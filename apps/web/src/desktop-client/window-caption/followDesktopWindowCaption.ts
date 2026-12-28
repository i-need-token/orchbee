import { DESKTOP_WINDOW_CAPTION_WINDOW_MESSAGE } from '@orchbee/desktop-client-protocol';

/**
 * The caption buttons' symbols read as the top bar's own icons, such as the new Tab button's, in
 * every theme.
 */
const CAPTION_SYMBOL_TOKEN = '--ob-sys-color-icon-secondary';
/** The window's ground, on which the row under the caption buttons lies. */
const CAPTION_SURFACE_TOKEN = '--ob-sys-color-surface-ground';
/** The attributes that select a theme: its polarity and its named color theme. */
const THEME_ATTRIBUTES = ['data-theme', 'data-color-theme'];
/** What the window's theme may have wear another one. */
const SIDE_PARTS = '[data-slot="workbench-rail"], [data-slot="workbench-left-panel"]';
/** A canvas keeps its previous fill when it cannot parse a color, so this fill marks a failed parse. */
const UNPARSED_FILL = '#010203';

function hexByte(value: number): string {
	return value.toString(16).padStart(2, '0');
}

/**
 * What the caption buttons stand on, at the window's end and, where a Linux desktop draws some or all
 * of them there, at its start: the rail or the Sidebar where one reaches under them, else the root.
 */
function elementsUnderCaption(targetWindow: Window): readonly Element[] {
	const { document, innerWidth, navigator } = targetWindow;
	const root = document.documentElement;
	const area = navigator.windowControlsOverlay?.getTitlebarAreaRect();
	if (area === undefined) return [root];
	const parts = [...document.querySelectorAll(SIDE_PARTS)];
	const under = [area.left / 2, (area.right + innerWidth) / 2]
		.filter((middle) => middle > 0 && middle < innerWidth)
		.map(
			(middle) =>
				parts.find((part) => {
					const { left, right } = part.getBoundingClientRect();
					return left <= middle && middle < right;
				}) ?? root,
		);
	return under.length === 0 ? [root] : under;
}

/**
 * The token's CSS color in an element's style, or null when the canvas cannot parse it. Tokens may be
 * `oklch()` or `color-mix()`, which the caption's color parser does not read, so the canvas converts
 * them to sRGB when it paints them.
 */
function resolveTokenFill(
	context: CanvasRenderingContext2D,
	style: CSSStyleDeclaration,
	token: string,
): string | null {
	const value = style.getPropertyValue(token).trim();
	context.fillStyle = UNPARSED_FILL;
	context.fillStyle = value;
	if (value === '' || context.fillStyle === UNPARSED_FILL) return null;
	return value;
}

/**
 * The symbol token's color as it reads on what the buttons stand on, as opaque `#rrggbb`, or null when
 * the canvas cannot parse one of the two tokens. The ground is opaque, so the result is opaque even
 * when the symbol token is translucent. The system takes one color for all buttons, so where they
 * stand on two themes it lies halfway, which shows on a light one and on a dark one.
 */
function resolveSymbolColor(
	targetWindow: Window,
	context: CanvasRenderingContext2D,
): string | null {
	const symbols: Uint8ClampedArray[] = [];
	for (const element of elementsUnderCaption(targetWindow)) {
		const style = targetWindow.getComputedStyle(element);
		const surface = resolveTokenFill(context, style, CAPTION_SURFACE_TOKEN);
		const symbol = resolveTokenFill(context, style, CAPTION_SYMBOL_TOKEN);
		if (surface === null || symbol === null) return null;
		context.clearRect(0, 0, 1, 1);
		context.fillStyle = surface;
		context.fillRect(0, 0, 1, 1);
		context.fillStyle = symbol;
		context.fillRect(0, 0, 1, 1);
		symbols.push(context.getImageData(0, 0, 1, 1).data);
	}
	const channel = (index: number): string => {
		const sum = symbols.reduce((total, symbol) => total + (symbol[index] ?? 0), 0);
		return hexByte(Math.round(sum / symbols.length));
	};
	return `#${channel(0)}${channel(1)}${channel(2)}`;
}

/**
 * Tells Main, through the preload, the color this document's theme gives the Windows caption
 * buttons' symbols: once now, and again whenever the theme attributes change, the root's or those of a
 * part that wears a theme of its own, so the buttons follow the application's theme, and the system's
 * when the theme follows it, without a restart.
 */
export function followDesktopWindowCaption(targetWindow: Window): void {
	const { document } = targetWindow;
	const canvas = document.createElement('canvas');
	canvas.width = 1;
	canvas.height = 1;
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (context === null) return;
	let sent: string | null = null;
	const report = (): void => {
		const symbolColor = resolveSymbolColor(targetWindow, context);
		if (symbolColor === null || symbolColor === sent) return;
		sent = symbolColor;
		targetWindow.postMessage(
			{ symbolColor, type: DESKTOP_WINDOW_CAPTION_WINDOW_MESSAGE },
			targetWindow.location.origin,
		);
	};
	const observer = new MutationObserver(report);
	observer.observe(document.documentElement, { attributeFilter: THEME_ATTRIBUTES, subtree: true });
	report();
}
