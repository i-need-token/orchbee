import * as React from 'react';

/**
 * Marks a row with `data-carded` while its card shows, for the row to keep the look it has under the
 * pointer once that has gone on to the card.
 */
export function useCardedRow(row: Element | undefined, open: boolean): void {
	React.useLayoutEffect(() => {
		if (row === undefined || !open) return undefined;
		row.toggleAttribute('data-carded', true);
		return () => {
			row.toggleAttribute('data-carded', false);
		};
	}, [open, row]);
}
