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
	/**
	 * The place for the file's own title actions, in the Panel's title bar or, for a file alone in its
	 * Tab, at the end of the Tab's row; null while there is none.
	 */
	readonly titleActions: HTMLElement | null;
	/** The size of the controls there. */
	readonly titleActionsSize: 'icon-sm' | 'icon-xs';
}

/**
 * Gives the file views a Panel's body that shows a file content, until the returned function takes it
 * back as the Panel stops showing it.
 */
export type WorkbenchPanelFileAttach = (file: WorkbenchPanelFile) => () => void;
