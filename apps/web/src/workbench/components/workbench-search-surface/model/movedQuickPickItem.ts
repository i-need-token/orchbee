/**
 * A move of a pick's active item, as VS Code's list keys make it. A section starts at the first item
 * and at each item after a separator. The `-or-item` moves go item by item while held keys quick
 * navigate, since the moves' own keys add to the modifier keys held then.
 */
export type WorkbenchQuickPickMove =
	| 'first'
	| 'last'
	| 'next'
	| 'next-section'
	| 'next-section-or-item'
	| 'previous'
	| 'previous-section'
	| 'previous-section-or-item';

type QuickPickRow = { readonly id: string; readonly kind: 'item' } | { readonly kind: 'separator' };

/** The first item of each section, and the place of the section `activeId` is in; -1 without one. */
function sectionStarts(
	rows: readonly QuickPickRow[],
	activeId: string | null,
): { readonly current: number; readonly starts: readonly string[] } {
	const starts: string[] = [];
	let current = -1;
	let startsSection = true;
	for (const row of rows) {
		if (row.kind === 'separator') {
			startsSection = true;
			continue;
		}
		if (startsSection) starts.push(row.id);
		if (row.id === activeId) current = starts.length - 1;
		startsSection = false;
	}
	return { current, starts };
}

/**
 * The item `move` makes active among a pick's rows, going round at either end; null while they hold
 * none. With none active, an item's move takes the first one, as VS Code's list does. A section's
 * move takes its section's first item; back, the active item's own section comes before the previous
 * one, and on, the last item takes the place of one that is active already, as in a list of a single
 * section.
 */
export function movedQuickPickItem(
	rows: readonly QuickPickRow[],
	activeId: string | null,
	move: WorkbenchQuickPickMove,
	navigating: boolean,
): string | null {
	const items = rows.flatMap((row) => (row.kind === 'item' ? [row.id] : []));
	const index = activeId === null ? -1 : items.indexOf(activeId);
	const itemAt = (step: 1 | -1): string | null =>
		items[index < 0 ? 0 : (index + step + items.length) % items.length] ?? null;
	const nextSection = (): string | null => {
		const { current, starts } = sectionStarts(rows, activeId);
		const start = starts[(current + 1) % starts.length] ?? null;
		return start === activeId ? (items.at(-1) ?? null) : start;
	};
	const previousSection = (): string | null => {
		const { current, starts } = sectionStarts(rows, activeId);
		const step = starts[current] === activeId ? -1 : 0;
		return starts[(current + step + starts.length) % starts.length] ?? null;
	};
	switch (move) {
		case 'first':
			return items[0] ?? null;
		case 'last':
			return items.at(-1) ?? null;
		case 'next':
			return itemAt(1);
		case 'next-section':
			return nextSection();
		case 'next-section-or-item':
			return navigating ? itemAt(1) : nextSection();
		case 'previous':
			return itemAt(-1);
		case 'previous-section':
			return previousSection();
		case 'previous-section-or-item':
			return navigating ? itemAt(-1) : previousSection();
	}
}
