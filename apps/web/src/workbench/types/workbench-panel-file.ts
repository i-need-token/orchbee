/** A Panel that shows a file content, with the element of its body that the content's view fills. */
export interface WorkbenchPanelFile {
	readonly content: {
		readonly contentId: string;
		/** Null until a window names the view of a file a layout placed by its path. */
		readonly editor: string | null;
		readonly label: string;
		readonly machine: string;
	};
	readonly element: HTMLElement;
	readonly panelId: string;
	/** The place in the Panel's title bar for the file's own title actions; null until the bar shows. */
	readonly titleActions: HTMLElement | null;
}

/**
 * Gives the file views a Panel's body that shows a file content, until the returned function takes it
 * back as the Panel stops showing it.
 */
export type WorkbenchPanelFileAttach = (file: WorkbenchPanelFile) => () => void;
