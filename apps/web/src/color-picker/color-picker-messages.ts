/** The words of a color picker, prepared in the person's language. */
export interface ColorPickerMessages {
	/** Names the area in which a person picks how saturated and how bright the color is. */
	readonly area: string;
	/** Says where the color stands in that area; both are shares from 0 to 1. */
	readonly areaValue: (saturation: number, brightness: number) => string;
	/** Names the picker, and the control that opens the area in a row of its own. */
	readonly color: string;
	/** Names the field that takes the color as hexadecimal digits. */
	readonly hex: string;
	readonly hue: string;
	readonly random: string;
}
