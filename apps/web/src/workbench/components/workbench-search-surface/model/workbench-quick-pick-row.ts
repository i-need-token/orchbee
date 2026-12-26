import type { ProductIconName } from '@orchbee/ui/components';

import type { NavigationIconView } from '../../../../navigation-icon';
import type { WorkbenchAgentStatusView } from '../../../utils/formatWorkbenchAgentStatus';

/**
 * The icon a pick's item shows before its label: VS Code's icon for a file, one of its own, an
 * Agent's state glyph as the sidebar draws it, or a Workspace's own icon.
 */
export type WorkbenchQuickPickIcon =
	| { readonly kind: 'agent'; readonly status: Pick<WorkbenchAgentStatusView, 'shape' | 'tone'> }
	| { readonly kind: 'file'; readonly name: string; readonly path: string }
	| { readonly kind: 'navigation'; readonly view: NavigationIconView }
	| { readonly kind: 'product'; readonly name: ProductIconName };

/** A span of an item's label or description that matched, `[start, end)` in UTF-16 units. */
type WorkbenchQuickPickRange = readonly [start: number, end: number];

/** What of an item's label and description shows as matched, as VS Code's quick pick highlights. */
export interface WorkbenchQuickPickHighlights {
	readonly description?: readonly WorkbenchQuickPickRange[] | undefined;
	readonly label?: readonly WorkbenchQuickPickRange[] | undefined;
}

/** A button at an item's end, as VS Code's Remove from Recently Opened; pressing it keeps the pick. */
export interface WorkbenchQuickPickButton {
	/**
	 * The icon in `icon`'s place while the pointer is over the item, as VS Code's editor picker turns
	 * the dot of unsaved edits into a cross. The button then shows at all times.
	 */
	readonly hoverIcon?: ProductIconName | undefined;
	readonly icon: ProductIconName;
	readonly id: string;
	/** The button's accessible name and tooltip. */
	readonly label: string;
}

/**
 * Words at an item's end in place of keys, as why it cannot run now or a Workspace's `Current`;
 * they never give way.
 */
export interface WorkbenchQuickPickEndText {
	readonly text: string;
	readonly tone: 'disabled' | 'muted' | 'secondary';
}

/**
 * A row of a search or pick box's list as it renders, without the value behind it: an item, the
 * label of a section of items, or a line of words that is no item, as a list's empty message.
 */
export type WorkbenchQuickPickRow =
	| {
			readonly accessibleName?: string | undefined;
			readonly buttons: readonly WorkbenchQuickPickButton[];
			readonly completes?: string | undefined;
			readonly description?: string | undefined;
			/** Shown grey; the keys and the pointer pass over it, and it accepts nothing. */
			readonly disabled?: boolean | undefined;
			/**
			 * Shown grey, as what stands on a machine that is not connected, yet the keys and the pointer
			 * stop on it and it accepts as any other.
			 */
			readonly dimmed?: boolean | undefined;
			readonly end?: WorkbenchQuickPickEndText | undefined;
			/**
			 * The description is a folder, which gives way from its start, so the folders nearest the
			 * item stay, as `…/components/quick-pick-list`.
			 */
			readonly folderDescription?: boolean | undefined;
			readonly highlights: WorkbenchQuickPickHighlights;
			readonly icon?: WorkbenchQuickPickIcon | undefined;
			readonly id: string;
			readonly italic: boolean;
			readonly keys?: string | undefined;
			readonly kind: 'item';
			readonly label: string;
			/** Leads on to more results, as Show All, rather than being one; its label is quieter. */
			readonly leads?: boolean | undefined;
	  }
	| {
			readonly id: string;
			readonly kind: 'message';
			readonly text: string;
	  }
	| {
			readonly buttons: readonly WorkbenchQuickPickButton[];
			readonly description?: string | undefined;
			/** What a press of one of its buttons names it by; null for a separator without any. */
			readonly id: string | null;
			readonly kind: 'separator';
			readonly label?: string | undefined;
	  };
