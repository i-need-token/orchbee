import type {
	AgentScreenRow,
	AgentScreenStretch,
} from '../../../../../../agent-conversation-model';

/** Whether a space of the stretch shows, by the ground under it or the line below it. */
function showsSpaces({ background, inverse, underline }: AgentScreenStretch): boolean {
	return background !== undefined || inverse === true || underline === true;
}

/** How many spaces the row starts with that do not show; null for a row that shows nothing. */
function marginOf(row: AgentScreenRow): number | null {
	let spaces = 0;
	for (const stretch of row) {
		if (showsSpaces(stretch)) return spaces;
		const start = stretch.text.search(/\S/u);
		if (start !== -1) return spaces + start;
		spaces += stretch.text.length;
	}
	return null;
}

function withoutStart(row: AgentScreenRow, characters: number): AgentScreenRow {
	let left = characters;
	return row.flatMap((stretch) => {
		const text = stretch.text.slice(left);
		left = Math.max(0, left - stretch.text.length);
		if (text === stretch.text) return [stretch];
		return text === '' ? [] : [{ ...stretch, text }];
	});
}

/**
 * The rows without the blank ones before and after what they show, and without the margin that all of
 * them keep to the edge of the terminal; none where they show nothing.
 */
export function trimmedRows(rows: readonly AgentScreenRow[]): readonly AgentScreenRow[] {
	const margins = rows.map(marginOf);
	const showing = margins.flatMap((spaces, index) => (spaces === null ? [] : [index]));
	const first = showing[0];
	const last = showing.at(-1);
	if (first === undefined || last === undefined) return [];
	const margin = Math.min(...margins.filter((spaces) => spaces !== null));
	return rows.slice(first, last + 1).map((row) => withoutStart(row, margin));
}
