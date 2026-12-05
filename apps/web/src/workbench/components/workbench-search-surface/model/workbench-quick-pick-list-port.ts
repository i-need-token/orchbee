/** What a list's rows hand to the box that shows them: the pointer and the presses on them. */
export interface WorkbenchQuickPickListPort {
	/** Accepts an item, as a click on it does. */
	readonly accept: (itemId: string) => void;
	/** Accepts an item and keeps the box open, as a middle click does where the box can. */
	readonly acceptInBackground: (itemId: string) => void;
	/** Makes an item active, as the pointer moving over it does. */
	readonly activate: (itemId: string) => void;
	/** Presses one of the buttons at a row's end. */
	readonly pressButton: (rowId: string, buttonId: string) => void;
	/** Checks or unchecks an item, in a pick of several. */
	readonly toggle: (itemId: string) => void;
}
