import { SYMBOL_ICON_NAMES, type SymbolIconName } from '@orchbee/ui/symbol-icon';

/** A symbol an icon can show, by its name among the symbols `SymbolIcon` draws. */
export type NavigationIconSymbolId = SymbolIconName;

/** The symbols a person can choose, in the order they are offered. */
export const NAVIGATION_ICON_SYMBOL_IDS: readonly NavigationIconSymbolId[] = SYMBOL_ICON_NAMES;

/** The symbol of a name; null for a name that is none, as one from a newer Client may be. */
export function navigationIconSymbolId(name: string): NavigationIconSymbolId | null {
	return NAVIGATION_ICON_SYMBOL_IDS.find((id) => id === name) ?? null;
}
