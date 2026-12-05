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

/** How a move goes past an item. */
export interface WorkbenchQuickPickMoveMode {
	/**
	 * Whether a move past either end goes round to the other one, as a quick navigate's chords cycle
	 * through the items. Otherwise it stops at the end, where the list may still be growing.
	 */
	readonly cycles: boolean;
	/** Whether held keys quick navigate, so that the `-or-item` moves go item by item. */
	readonly navigating: boolean;
}

type QuickPickRow =
	| { readonly disabled?: boolean | undefined; readonly id: string; readonly kind: 'item' }
	| { readonly kind: 'message' | 'separator' };

/** Whether a move can make the row active: an item that is not disabled. */
function reachable(row: QuickPickRow): row is Extract<QuickPickRow, { readonly kind: 'item' }> {
	return row.kind === 'item' && row.disabled !== true;
}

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
		if (!reachable(row)) continue;
		if (startsSection) starts.push(row.id);
		if (row.id === activeId) current = starts.length - 1;
		startsSection = false;
	}
	return { current, starts };
}

/**
 * The item `move` makes active among a pick's rows; null while they hold none. A disabled item and a
 * line of words are no choice, which moves pass over. With none active, an item's or a section's
 * move takes the first item, as VS Code's list does. A section's move takes its section's first
 * item: back, the active item's own section comes before the previous one, and on, the last item
 * takes the place of the last section's. Past an end a move stops, unless it cycles.
 */
export function movedQuickPickItem(
	rows: readonly QuickPickRow[],
	activeId: string | null,
	move: WorkbenchQuickPickMove,
	{ cycles, navigating }: WorkbenchQuickPickMoveMode,
): string | null {
	const items = rows.flatMap((row) => (reachable(row) ? [row.id] : []));
	const index = activeId === null ? -1 : items.indexOf(activeId);
	const itemAt = (step: 1 | -1): string | null => {
		if (index < 0) return items[0] ?? null;
		const next = index + step;
		const place = cycles
			? (next + items.length) % items.length
			: Math.min(Math.max(next, 0), items.length - 1);
		return items[place] ?? null;
	};
	const nextSection = (): string | null => {
		const { current, starts } = sectionStarts(rows, activeId);
		const next = current + 1;
		if (next < starts.length) return starts[next] ?? null;
		if (cycles && activeId === items.at(-1)) return starts[0] ?? null;
		return items.at(-1) ?? null;
	};
	const previousSection = (): string | null => {
		const { current, starts } = sectionStarts(rows, activeId);
		if (current < 0) return starts[0] ?? null;
		if (starts[current] !== activeId) return starts[current] ?? null;
		if (current > 0) return starts[current - 1] ?? null;
		return cycles ? (starts.at(-1) ?? null) : (starts[0] ?? null);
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
