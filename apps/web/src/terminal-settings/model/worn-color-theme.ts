import { ACCENT_COLOR_TOKENS, accentColorTokens } from '@orchbee/design-tokens/accent-color';
import { orchbeeTerminalColorTheme, type TerminalColorTheme } from '@orchbee/terminal';

/**
 * An element that wears a color theme, the document's root or a part of its window: the attributes
 * select the theme, and the style has a chosen theme color.
 */
export type ThemedElement = Pick<HTMLElement, 'dataset'> & {
	readonly style: Pick<CSSStyleDeclaration, 'removeProperty' | 'setProperty'>;
};

/**
 * `data-theme` keeps its polarity meaning; a named theme adds `data-color-theme` on the same element,
 * and the Orchbee pair sets none, so the hand-authored mapping applies.
 */
export function wearColorTheme(
	{ dataset }: ThemedElement,
	{ id, polarity }: TerminalColorTheme,
): void {
	dataset['theme'] = polarity;
	if (id === orchbeeTerminalColorTheme(polarity).id) delete dataset['colorTheme'];
	else dataset['colorTheme'] = id;
}

/**
 * Lays a chosen theme color over the tokens of the theme the elements wear; on automatic the theme's
 * own stand.
 */
export function wearAccentColor(
	elements: Iterable<ThemedElement>,
	theme: TerminalColorTheme,
	accentColor: string,
): void {
	const tokens = accentColor === 'auto' ? null : accentColorTokens(accentColor, theme);
	for (const { style } of elements) {
		for (const token of ACCENT_COLOR_TOKENS) {
			if (tokens === null) style.removeProperty(token);
			else style.setProperty(token, tokens[token]);
		}
	}
}

/** Gives a part of the window back to the theme around it. */
export function takeOffColorTheme({ dataset, style }: ThemedElement): void {
	delete dataset['theme'];
	delete dataset['colorTheme'];
	for (const token of ACCENT_COLOR_TOKENS) style.removeProperty(token);
}
