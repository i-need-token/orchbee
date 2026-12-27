/** The background polarity a color theme is designed for. */
export type TerminalColorThemePolarity = 'dark' | 'light';

/** ANSI colors 0-15 as packed `0xRRGGBB` values: the normal set, then the bright set. */
export interface TerminalAnsiColors {
	readonly black: number;
	readonly red: number;
	readonly green: number;
	readonly yellow: number;
	readonly blue: number;
	readonly magenta: number;
	readonly cyan: number;
	readonly white: number;
	readonly brightBlack: number;
	readonly brightRed: number;
	readonly brightGreen: number;
	readonly brightYellow: number;
	readonly brightBlue: number;
	readonly brightMagenta: number;
	readonly brightCyan: number;
	readonly brightWhite: number;
}

/** What a window wears under a theme, for a color that has to be told from it or read on it. */
interface WindowColors {
	/** What the panels lie on. */
	readonly ground: number;
	readonly panel: number;
	/** The current row of a list, menus and dialogs. */
	readonly raised: number;
	/** Its body text. */
	readonly ink: number;
}

/** One shipped color theme's colors, generated from `crates/color-themes`. */
export interface TerminalColorTheme {
	/** The stable kebab-case id that the `lightTheme` and `darkTheme` preferences store. */
	readonly id: string;
	/** The kebab-case family pairing a light and a dark sibling. */
	readonly family: string;
	readonly polarity: TerminalColorThemePolarity;
	/** A theme known from elsewhere, as opposed to one drawn for Orchbee. */
	readonly classic: boolean;
	readonly background: number;
	readonly foreground: number;
	readonly cursor: number;
	readonly cursorText: number;
	/** The theme's selection fill, or the resolver's derived one when the source publishes none. */
	readonly selectionBackground: number;
	readonly selectionForeground: number;
	readonly window: WindowColors;
	readonly ansi: TerminalAnsiColors;
}

/** The default theme of each polarity. */
export interface TerminalColorThemePair {
	readonly dark: TerminalColorTheme;
	readonly light: TerminalColorTheme;
}
