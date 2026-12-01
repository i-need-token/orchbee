/** A view's checkbox in the menus that show and hide a container's views. */
export interface ViewSectionToggle {
	readonly checked: boolean;
	/** Whether the view always shows. */
	readonly disabled: boolean;
	readonly id: string;
	readonly label: string;
	readonly run: () => void;
}

/** The views of the container a section is in, which the section's menus show and hide. */
export interface ViewSectionViews {
	/** The section's own view, one of the toggles. */
	readonly id: string;
	readonly toggles: readonly ViewSectionToggle[];
}
