import * as React from 'react';

import { VIRTUAL_TREE_ROW_HEIGHT } from '../../../../virtual-tree';
import type { RowNote } from '../model/row-notes';

/** A row of one line is as high as a row of every list of the product. */
const ROW_PX = VIRTUAL_TREE_ROW_HEIGHT;
const TWO_LINES_PX = 44;
const NOTE_PX = 16;
/** The room notes add to a row, so that the last one does not touch the end of the row's tile. */
const NOTES_END_PX = 2;

/**
 * How high each row of a list is, by its lines and the notes below them. The list measures all its rows
 * again whenever this function is another one, so it is the same while they stay as high.
 */
export function useRowHeight<Item extends { readonly key: string }>(
	notes: ReadonlyMap<string, readonly RowNote[]>,
	hasTwoLines: (item: Item) => boolean,
): (row: { readonly element: Item }) => number {
	const noted = JSON.stringify([...notes].map(([key, { length }]) => [key, length]));
	return React.useMemo(() => {
		const lines = new Map<unknown, unknown>(JSON.parse(noted));
		return ({ element }) => {
			const noteCount = Number(lines.get(element.key) ?? 0);
			return (
				(hasTwoLines(element) ? TWO_LINES_PX : ROW_PX) +
				(noteCount === 0 ? 0 : NOTE_PX * noteCount + NOTES_END_PX)
			);
		};
	}, [hasTwoLines, noted]);
}
