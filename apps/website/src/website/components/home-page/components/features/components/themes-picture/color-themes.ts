import { terminalSettingsMessages as names } from '@orchbee/i18n';
import { resolveTerminalColorTheme } from '@orchbee/terminal/color-themes';

import type { DesktopWindowTheme } from '../../../../../desktop-window/DesktopWindow';

/** A color theme with the name the product gives it. */
export interface NamedColorTheme extends DesktopWindowTheme {
	readonly label: (typeof names)[keyof typeof names];
}

/** The product's own color themes in its order, ten light and ten dark ones, each kind led by the one
 * the product starts with. */
export const LIGHT_THEMES: readonly NamedColorTheme[] = [
	{ polarity: 'light', label: names.colorThemeNamePaper },
	{ polarity: 'light', name: 'snow', label: names.colorThemeNameSnow },
	{ polarity: 'light', name: 'linen', label: names.colorThemeNameLinen },
	{ polarity: 'light', name: 'sage', label: names.colorThemeNameSage },
	{ polarity: 'light', name: 'mint', label: names.colorThemeNameMint },
	{ polarity: 'light', name: 'mist', label: names.colorThemeNameMist },
	{ polarity: 'light', name: 'sky', label: names.colorThemeNameSky },
	{ polarity: 'light', name: 'lilac', label: names.colorThemeNameLilac },
	{ polarity: 'light', name: 'blush', label: names.colorThemeNameBlush },
	{ polarity: 'light', name: 'peach', label: names.colorThemeNamePeach },
];
export const DARK_THEMES: readonly NamedColorTheme[] = [
	{ polarity: 'dark', label: names.colorThemeNameInk },
	{ polarity: 'dark', name: 'graphite', label: names.colorThemeNameGraphite },
	{ polarity: 'dark', name: 'midnight', label: names.colorThemeNameMidnight },
	{ polarity: 'dark', name: 'slate', label: names.colorThemeNameSlate },
	{ polarity: 'dark', name: 'pine', label: names.colorThemeNamePine },
	{ polarity: 'dark', name: 'fjord', label: names.colorThemeNameFjord },
	{ polarity: 'dark', name: 'plum', label: names.colorThemeNamePlum },
	{ polarity: 'dark', name: 'wine', label: names.colorThemeNameWine },
	{ polarity: 'dark', name: 'espresso', label: names.colorThemeNameEspresso },
	{ polarity: 'dark', name: 'onyx', label: names.colorThemeNameOnyx },
];

/** What the window paints in a theme: the ground, a panel, the raised row and the ink, six hexadecimal
 * digits each. `activateThemes` settles the theme color a visitor chooses against them. */
export function windowColors({ name = '', polarity }: DesktopWindowTheme): string {
	const { ground, panel, raised, ink } = resolveTerminalColorTheme(polarity, name).window;
	return [ground, panel, raised, ink].map((color) => color.toString(16).padStart(6, '0')).join(' ');
}
