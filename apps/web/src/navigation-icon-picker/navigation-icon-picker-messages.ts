import type { NavigationIconSymbolId } from '../navigation-icon';

/** The words of the chooser of an icon, prepared in the person's language. */
export interface NavigationIconPickerMessages {
	/** Names the control that shows the icon's color and opens the area in which to pick one. */
	readonly color: string;
	/** Names the area in which a person picks how saturated and how bright the color is. */
	readonly colorArea: string;
	/** Says where the color stands in that area; both are shares from 0 to 1. */
	readonly colorAreaValue: (saturation: number, brightness: number) => string;
	/** Names the field that takes the color as hexadecimal digits. */
	readonly colorHex: string;
	readonly colorHue: string;
	readonly imageChoose: string;
	/** Says that a chosen file could not be shown as an image. */
	readonly imageFailed: string;
	readonly imageTab: string;
	readonly random: string;
	/** Names one of the shapes on offer by its place among them, counted from 1. */
	readonly shapeName: (number: number) => string;
	readonly shapesTab: string;
	readonly symbolName: (symbol: NavigationIconSymbolId) => string;
	/** Stands in place of the symbols while none matches the search. */
	readonly symbolsNone: string;
	/** Names the field that searches the symbols, and stands in it while it is empty. */
	readonly symbolsSearch: string;
	readonly symbolsTab: string;
	/** Names the field of the icon's own characters. */
	readonly textLabel: string;
	readonly textTab: string;
	/** Names the chooser after the Project or Workspace whose icon it changes. */
	readonly title: (name: string) => string;
}
