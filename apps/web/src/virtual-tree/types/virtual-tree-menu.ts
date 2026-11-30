/** One row of a tree's context menu, which runs a command on the tree's rows. */
export interface VirtualTreeMenuItem {
	readonly disabled: boolean;
	/** Tells the row from its menu's others. */
	readonly id: string;
	readonly label: string;
	readonly run: () => void;
	/** The keys that run the command now, which VS Code's menus show beside a command. */
	readonly shortcut: string | undefined;
}

/** The rows between two separators. */
export type VirtualTreeMenuGroup = readonly VirtualTreeMenuItem[];
