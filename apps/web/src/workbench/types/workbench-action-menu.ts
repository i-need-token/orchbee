import type { ProductIconName } from '@orchbee/ui/components';
import type * as React from 'react';

/**
 * What a row ends with under its group's columns: a figure at the end of each column, a low one
 * called out, or one word across them all, as a machine that cannot take a terminal says its state.
 */
export type WorkbenchActionMenuCells =
	| {
			readonly figures: readonly { readonly low: boolean; readonly text: string }[];
			readonly kind: 'figures';
	  }
	| { readonly kind: 'word'; readonly text: string };

export interface WorkbenchActionMenuCommand {
	/** The row's accessible name where its end says more than its label, as a machine's figures do. */
	readonly accessibleLabel?: string | undefined;
	/** What the row ends with under its group's columns, which a row with a shortcut never has. */
	readonly cells?: WorkbenchActionMenuCells | undefined;
	readonly destructive?: boolean;
	/** Metadata the trailing slot shows where the command has no shortcut, such as why it is unavailable. */
	readonly detail?: string | undefined;
	readonly disabled?: boolean;
	/**
	 * Whether it opens a page in the person's own browser, which an arrow in the place of a shortcut
	 * says, and `accessibleLabel` in words.
	 */
	readonly external?: boolean | undefined;
	readonly icon: ProductIconName;
	readonly id: string;
	readonly kind: 'command';
	readonly label: string;
	readonly leadingMark?: React.ReactNode;
	/**
	 * A phrase that stands whole under the label: why the row is unavailable, or what a person gets
	 * from it where nothing on screen shows that yet.
	 */
	readonly note?: string | undefined;
	readonly onSelect: (event: React.MouseEvent<HTMLElement>) => void;
	readonly shortcut?: string | undefined;
	/** The menu widens to show the whole label, as for one that says in words what the row makes. */
	readonly whole?: boolean | undefined;
}

export interface WorkbenchActionMenuGroup {
	/** The group's accessible name where no `label` heads it, as its rows' marks say what they are. */
	readonly accessibleLabel?: string | undefined;
	/**
	 * The names of up to four columns its rows end with, as Change machine's figures stand: its label
	 * ends with them, each over the cells under it, and the menu holding it widens to fit them.
	 */
	readonly columns?: readonly string[] | undefined;
	readonly commands: readonly WorkbenchActionMenuCommand[];
	readonly id: string;
	readonly label?: string | undefined;
}

interface WorkbenchActionMenuSeparator {
	readonly id: string;
	readonly kind: 'separator';
}

interface WorkbenchActionMenuSubmenu {
	readonly groups: readonly WorkbenchActionMenuGroup[];
	readonly icon: ProductIconName;
	readonly id: string;
	readonly kind: 'submenu';
	readonly label: string;
	/** Hears the submenu open and close, as a list that reads live facts only while open does. */
	readonly onOpenChange?: ((open: boolean) => void) | undefined;
	/** The menu widens to show the whole label, as it does for a command. */
	readonly whole?: boolean | undefined;
}

/**
 * A menu within the menu: whatever a menu holds, menus of its own included, read as it opens and kept
 * until it closes, for a list that says where things stand right then.
 */
interface WorkbenchActionMenuNested {
	readonly entries: () => readonly WorkbenchActionMenuEntry[];
	readonly icon: ProductIconName;
	readonly id: string;
	readonly kind: 'menu';
	readonly label: string;
	/** Reads `entries` again whenever the menu draws, for a list whose owner keeps its rows in place. */
	readonly live?: boolean | undefined;
	/** Hears the menu open and close, as a list that looks for more only while open does. */
	readonly onOpenChange?: ((open: boolean) => void) | undefined;
}

/**
 * A whole catalog under a search field: the groups `groups` finds for a query, which leave out a group
 * with no row. A group's label heads its rows and a separator stands between groups.
 */
export interface WorkbenchActionMenuCatalog {
	readonly emptyLabel: (query: string) => string;
	readonly groups: (query: string) => readonly WorkbenchActionMenuGroup[];
	/** Hears each query as it is typed, for a list that also looks further than its own rows. */
	readonly onQueryChange?: ((query: string) => void) | undefined;
	/** The search field's name. Absent, there is no field, as for a list short enough without one. */
	readonly searchLabel?: string | undefined;
}

/** A catalog that is a menu's whole content, as a button that opens the list of machines has it. */
interface WorkbenchActionMenuCatalogContent extends WorkbenchActionMenuCatalog {
	readonly id: string;
	readonly kind: 'catalog';
}

/**
 * A submenu listing a whole catalog. With `onSelect` its row is a command too, as a split button is: a
 * press, Enter or Space runs the command and closes the menu, and →, a right-click or the arrow the row
 * shows opens the submenu, which `submenuLabel` names.
 */
export interface WorkbenchActionMenuSearchSubmenu extends WorkbenchActionMenuCatalog {
	readonly icon: ProductIconName;
	readonly id: string;
	readonly kind: 'search-submenu';
	readonly label: string;
	/** Hears the submenu open and close, as a list that reads live facts only while open does. */
	readonly onOpenChange?: ((open: boolean) => void) | undefined;
	readonly onSelect?: (() => void) | undefined;
	readonly submenuLabel?: string | undefined;
	/** Its rows hold names as long as a branch's, for which the submenu is a wide one. */
	readonly wide?: boolean | undefined;
}

/**
 * One value chosen among a few: a submenu whose options are the values, the one in force checked.
 * Choosing an option asks for it; the check moves only when `value` does.
 */
export interface WorkbenchActionMenuChoice {
	readonly icon: ProductIconName;
	readonly id: string;
	readonly kind: 'choice';
	readonly label: string;
	readonly options: readonly {
		readonly id: string;
		readonly label: string;
		readonly onSelect: () => void;
	}[];
	readonly value: string;
}

/** One thing that a press switches on or off, with a check at the row's end while it is on. */
export interface WorkbenchActionMenuCheck {
	readonly checked: boolean;
	readonly icon: ProductIconName;
	readonly id: string;
	readonly kind: 'check';
	readonly label: string;
	readonly onToggle: () => void;
}

/** A few things, each switched on and off by itself: a submenu of checks, which a press leaves open. */
interface WorkbenchActionMenuChecks {
	readonly checks: readonly {
		readonly checked: boolean;
		readonly id: string;
		readonly label: string;
		readonly onToggle: () => void;
	}[];
	readonly icon: ProductIconName;
	readonly id: string;
	readonly kind: 'checks';
	readonly label: string;
}

export type WorkbenchActionMenuEntry =
	| WorkbenchActionMenuCatalogContent
	| WorkbenchActionMenuCheck
	| WorkbenchActionMenuCommand
	| (WorkbenchActionMenuGroup & { readonly kind: 'group' })
	| WorkbenchActionMenuNested
	| WorkbenchActionMenuSearchSubmenu
	| WorkbenchActionMenuSeparator
	| WorkbenchActionMenuSubmenu;

/**
 * What a context menu shows: a choice and a submenu of checks show only there, as no ellipsis menu
 * holds one.
 */
export type WorkbenchActionContextMenuEntry =
	| WorkbenchActionMenuChecks
	| WorkbenchActionMenuChoice
	| WorkbenchActionMenuEntry;
