/** Where an item sits along its list, measured from the list's start. */
export interface ReorderSlot {
	readonly size: number;
	readonly start: number;
}

/** What a drag shows: where the held items stand once let go, and how far each item moves. */
export interface ReorderSqueeze {
	/** How many of the other items stand before the held ones once those are let go. */
	readonly index: number;
	/** How far each item, the held ones included, moves along the list from its slot. */
	readonly offsets: readonly number[];
}

/**
 * The squeeze motion of a drag along a list. The held items, `held` in the list's order, stand side by
 * side with the pressed one at `start`, kept within the list. Once their leading edge crosses another
 * item's midpoint, that item and every item between them slide into the place they left; crossing back
 * slides them home.
 */
export function squeezeReorder(
	slots: readonly ReorderSlot[],
	held: readonly number[],
	pressed: number,
	start: number,
	gap: number,
): ReorderSqueeze {
	// How far each held item stands from the first, and the room they take with the gap after them.
	const within = new Map<number, number>();
	let room = 0;
	for (const place of held) {
		within.set(place, room);
		room += (slots[place]?.size ?? 0) + gap;
	}
	const first = slots[0]?.start ?? 0;
	const last = slots.at(-1) ?? { size: 0, start: first };
	const size = room - gap;
	const furthest = last.start + last.size - size;
	const heldStart = Math.min(Math.max(start - (within.get(pressed) ?? 0), first), furthest);
	let index = 0;
	// The room that the held items before a place leave there.
	let left = 0;
	const offsets = slots.map((slot, place) => {
		const inside = within.get(place);
		if (inside !== undefined) {
			left += slot.size + gap;
			return heldStart + inside - slot.start;
		}
		const middle = slot.start - left + slot.size / 2;
		const before = place < pressed ? heldStart >= middle : heldStart + size > middle + room;
		if (before) index += 1;
		return (before ? 0 : room) - left;
	});
	return { index, offsets };
}
