import type { ChangesCardFit } from '../../../ShownChanges';

/** From where to where something shows, in client Y coordinates. */
export interface Extent {
	readonly bottom: number;
	readonly top: number;
}

/** The gap between a card and what was pressed. */
const GAP = 4;
/** How far a card keeps from the list's edges, clear of what the list has stand at them. */
const CLEAR = 36;
/** How much room below what was pressed is enough for a card not to look for more above. */
const AMPLE = 320;
/** The least room a card shows anything worth reading in: its head and a few lines. */
const LEAST = 128;

/**
 * Where a card of changes stands in the list `view` so that it hides nothing a person goes on with:
 * below the row it was opened from where there is ample room, as what opens in place does, and else
 * on whichever side has more, which at the end of a conversation is above. In a row that leaves no
 * room on either side, as a long list of files, it stands by the `line` pressed instead. `kept` is
 * the side of a card that stands already. Null where even the line leaves too little.
 */
export function fitChangesCard(
	view: Extent,
	row: Extent,
	line: Extent,
	kept: ChangesCardFit['side'] | null,
): ChangesCardFit | null {
	for (const anchor of [row, line]) {
		const above = anchor.top - GAP - view.top - CLEAR;
		const below = view.bottom - CLEAR - anchor.bottom - GAP;
		const side = kept ?? (below >= Math.min(AMPLE, above) ? 'below' : 'above');
		const room = side === 'above' ? above : below;
		if (room < LEAST) continue;
		const edge = side === 'above' ? anchor.top - GAP : anchor.bottom + GAP;
		return { edge: edge - row.top, room, side };
	}
	return null;
}
