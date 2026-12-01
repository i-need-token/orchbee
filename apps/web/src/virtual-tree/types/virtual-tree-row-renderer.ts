import type * as React from 'react';

import type { VirtualTreeHighlight, VirtualTreeRow } from '../model/virtual-tree-types';

/** What `VirtualTreeSegments` draws the items of a compact row with, besides their names. */
interface VirtualTreeCompactRowState {
	/** The row element's id, which each item's element id extends; null for a sticky row. */
	readonly id: string | null;
	/** The row's own item's level; the items above it in the row are one level up each. */
	readonly level: number;
	/** Whether the row is expanded, which every item of it announces; undefined when it cannot be. */
	readonly expanded: boolean | undefined;
	readonly positionInSet: number;
	readonly setSize: number;
	readonly selected: boolean;
	/** The index of the focused item while the row has focus; -1 otherwise. */
	readonly focused: number;
	/** The index of the joined item a drag would drop on; -1 otherwise. */
	readonly drop: number;
}

/** A row's state as its renderer draws it. */
export interface VirtualTreeRowState {
	readonly focused: boolean;
	readonly selected: boolean;
	/** Whether the pointer is over the row, which draws its inline buttons only when they show. */
	readonly hovered: boolean;
	/**
	 * For a row that shows several items, what `VirtualTreeSegments` needs to draw them, so the
	 * renderer passes this state on to it whole; null for a row of one item.
	 */
	readonly compact: VirtualTreeCompactRowState | null;
	/**
	 * The characters of the row's `keyboardNavigationLabel` that the find matched, for
	 * `VirtualTreeLabel` or `VirtualTreeSegments` to highlight; empty while it matched none.
	 */
	readonly highlights: readonly VirtualTreeHighlight[];
	/** The index of the text `highlights` are in, for a row whose label has several; else 0. */
	readonly highlightedLabel: number;
	/**
	 * Whether this draws the row's sticky copy at the top of the view, which leaves what holds the
	 * row's own state, such as an input for its name, to the row itself.
	 */
	readonly sticky: boolean;
}

/**
 * What a row starts with in place of its indentation, as VS Code's source control graph starts its
 * rows with their lanes.
 */
export interface VirtualTreeRowLead {
	readonly content: React.ReactNode;
	/** How many levels the row indents after its lead. */
	readonly depth: number;
	/** Whether the twistie keeps its room. */
	readonly twistie: boolean;
}

/** A row's lead, or null for a row that indents by its depth. */
export type VirtualTreeRowLeadRenderer<K, T> = (
	row: VirtualTreeRow<K, T>,
) => VirtualTreeRowLead | null;

/**
 * Draws a row's content; the tree draws the row around it, with its indentation and twistie. It runs
 * when the row's slot shows another row, or when the row's revision, position or state changes;
 * content that depends on other data subscribes to that data itself. A compact row's content draws
 * its items with `VirtualTreeSegments`.
 */
export type VirtualTreeRowRenderer<K, T> = (
	row: VirtualTreeRow<K, T>,
	state: VirtualTreeRowState,
) => React.ReactNode;
