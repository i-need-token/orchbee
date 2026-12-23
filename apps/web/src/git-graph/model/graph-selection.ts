/** The rows chosen in the graph, by what they show, so that they stay chosen as the history moves. */
export interface GraphSelection {
	/** The row the keys act from; null while none does. */
	readonly active: string | null;
	/** Where a range starts, which Shift extends to the row chosen. */
	readonly anchor: string | null;
	/** Every row chosen, in the order they were. */
	readonly chosen: readonly string[];
}

export const NO_SELECTION: GraphSelection = { active: null, anchor: null, chosen: [] };

/** How a row is chosen: alone, with those chosen before, or with every row from the anchor on. */
export type GraphChoice = 'only' | 'range' | 'toggle';

/** The selection after a row was chosen; `between` lists the rows of a range from top to bottom. */
export function choose(
	selection: GraphSelection,
	key: string,
	choice: GraphChoice,
	between: (from: string, to: string) => readonly string[],
): GraphSelection {
	const { anchor, chosen } = selection;
	if (choice === 'range' && anchor !== null) {
		return { active: key, anchor, chosen: between(anchor, key) };
	}
	if (choice === 'toggle') {
		const rest = chosen.filter((each) => each !== key);
		const left = rest.length === chosen.length ? [...chosen, key] : rest;
		return { active: key, anchor: key, chosen: left };
	}
	return { active: key, anchor: key, chosen: [key] };
}
