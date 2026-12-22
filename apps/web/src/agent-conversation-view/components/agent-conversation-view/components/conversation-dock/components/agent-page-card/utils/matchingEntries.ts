import type { PageChoice, PageEntry } from '../types/page-layout';

function matches({ text, value }: PageChoice, words: string): boolean {
	return `${text}\n${value ?? ''}`.toLowerCase().includes(words);
}

/**
 * The choices that hold what the person typed, under the titles they stand under; all of a page's
 * entries while they typed nothing.
 */
export function matchingEntries(entries: readonly PageEntry[], typed: string): PageEntry[] {
	const words = typed.trim().toLowerCase();
	if (words === '') return [...entries];
	const found: PageEntry[] = [];
	let heading: PageEntry | null = null;
	for (const entry of entries) {
		if (entry.kind === 'heading') heading = entry;
		if (entry.kind !== 'choice' || !matches(entry.choice, words)) continue;
		if (heading !== null) found.push(heading);
		heading = null;
		found.push(entry);
	}
	return found;
}
