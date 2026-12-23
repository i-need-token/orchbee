/** What the page's filter asks for: a number, or words. */
export type PageFilter =
	| { readonly kind: 'number'; readonly text: string; readonly value: number }
	| { readonly kind: 'words'; readonly words: readonly string[] };

/** What of a row a filter reads. */
interface FilteredRow {
	/** Its ports, or its process's identifier: a number finds one that starts with it. */
	readonly numbers: readonly number[];
	readonly texts: readonly string[];
}

/** The largest port, below which a whole number may be one. */
const LARGEST_PORT = 65_535;

/** What the text of the filter field asks for; null while it asks for nothing. */
export function readPageFilter(text: string): PageFilter | null {
	const asked = text.trim().replace(/^:(?=\d)/u, '');
	if (asked === '') return null;
	if (/^\d+$/u.test(asked)) return { kind: 'number', text: asked, value: Number(asked) };
	return { kind: 'words', words: asked.toLocaleLowerCase().split(/\s+/u) };
}

/** The port a filter names whole, whose holder somebody may be looking for; null for any other. */
export function filteredPort(filter: PageFilter | null): number | null {
	return filter?.kind === 'number' && filter.value > 0 && filter.value <= LARGEST_PORT
		? filter.value
		: null;
}

/** Whether a filter finds a row: a number that starts one of its numbers, or every word in its texts. */
export function matchesFilter(filter: PageFilter | null, row: FilteredRow): boolean {
	if (filter === null) return true;
	if (filter.kind === 'number') {
		return row.numbers.some((number) => String(number).startsWith(filter.text));
	}
	const texts = row.texts.map((text) => text.toLocaleLowerCase());
	return filter.words.every((word) => texts.some((text) => text.includes(word)));
}
