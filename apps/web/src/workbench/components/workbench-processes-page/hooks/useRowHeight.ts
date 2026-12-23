import * as React from 'react';

import type { RowNote } from '../model/row-notes';

const ROW_PX = 28;
/** A row that writes in two lines what a wide page writes in one. */
const NARROW_ROW_PX = 44;
const NOTE_PX = 16;

/**
 * How high each row of a list is, by the notes below it and the width of the page. The list measures
 * all its rows again whenever this function is another one, so it is the same while they stay as high.
 */
export function useRowHeight<Item extends { readonly key: string }>(
	notes: ReadonlyMap<string, readonly RowNote[]>,
	narrow: boolean,
	isGroup: (item: Item) => boolean,
): (row: { readonly element: Item }) => number {
	const noted = JSON.stringify([...notes].map(([key, { length }]) => [key, length]));
	return React.useMemo(() => {
		const lines = new Map<unknown, unknown>(JSON.parse(noted));
		return ({ element }) =>
			(narrow && !isGroup(element) ? NARROW_ROW_PX : ROW_PX) +
			NOTE_PX * Number(lines.get(element.key) ?? 0);
	}, [isGroup, narrow, noted]);
}
