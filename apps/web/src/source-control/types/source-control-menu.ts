/** One menu row: a command, a toggle, or one choice of a group that checks the choice in force. */
export interface SourceControlMenuCommand {
	readonly checked: boolean;
	readonly disabled: boolean;
	readonly id: string;
	readonly label: string;
	readonly onSelect: () => void;
}

/** A row that opens a menu of its own. */
interface SourceControlSubmenu {
	readonly groups: readonly SourceControlMenuGroup[];
	readonly id: string;
	readonly label: string;
}

export type SourceControlMenuRow = SourceControlMenuCommand | SourceControlSubmenu;

/** The rows between two separators: the choices of one setting, toggles, or commands and submenus. */
export type SourceControlMenuGroup =
	| { readonly kind: 'choice' | 'toggles'; readonly rows: readonly SourceControlMenuCommand[] }
	| { readonly kind: 'rows'; readonly rows: readonly SourceControlMenuRow[] };
