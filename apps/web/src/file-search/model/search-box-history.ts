import type { TextSearchInput } from './text-search-query';

/** How many texts VS Code's history input box keeps. */
export const SEARCH_BOX_HISTORY_LIMIT = 100;
/** How long after a search VS Code waits before what its boxes hold joins their histories. */
export const SEARCH_HISTORY_DELAY = 2000;
/** How long the replace box stays as it is before its text joins its history. */
export const REPLACE_HISTORY_DELAY = 500;

/**
 * What a box of VS Code's search widgets held before, the newest last, and the text Up and Down have
 * come to, as VS Code's history input box keeps them. A text that joins is the newest, and Up comes to
 * it next.
 */
export class SearchBoxHistory {
	readonly #changed: () => void;
	/** The text come to; past the newest while there is none. */
	#index: number;
	#texts: readonly string[];

	/** `changed` hears of each text that joins. */
	constructor(texts: readonly string[], changed: () => void) {
		this.#changed = changed;
		this.#texts = texts.slice(-SEARCH_BOX_HISTORY_LIMIT);
		this.#index = this.#texts.length;
	}

	/** The texts, the newest last. */
	get texts(): readonly string[] {
		return this.#texts;
	}

	/** Takes what the box holds, unless it is empty, the text come to, or the newest with none come to. */
	add(text: string): void {
		if (text === '' || text === (this.#texts[this.#index] ?? this.#texts.at(-1))) return;
		this.#texts = [...this.#texts.filter((each) => each !== text), text].slice(
			-SEARCH_BOX_HISTORY_LIMIT,
		);
		this.#index = this.#texts.length;
		this.#changed();
	}

	/** Up from what the box holds: the text before, or the oldest again; null where there is none. */
	previous(text: string): string | null {
		if (!this.#texts.includes(text)) this.add(text);
		const previous = this.#comeTo(this.#index - 1);
		return previous === text ? this.#comeTo(this.#index - 1) : previous;
	}

	/** Down from what the box holds: the text after, and nothing past the newest. */
	next(text: string): string {
		if (!this.#texts.includes(text)) this.add(text);
		const next = this.#comeTo(this.#index + 1);
		return (next === text ? this.#comeTo(this.#index + 1) : next) ?? '';
	}

	#comeTo(index: number): string | null {
		this.#index = Math.min(Math.max(index, 0), this.#texts.length);
		return this.#texts[this.#index] ?? null;
	}
}

/** The boxes of the search widgets that keep a history, as VS Code's do. */
export type SearchHistoryBox = 'excludes' | 'includes' | 'pattern' | 'replace';

/** The histories of the search widgets' boxes. */
export type SearchBoxHistories = Readonly<Record<SearchHistoryBox, SearchBoxHistory>>;
/** The histories of the boxes a search reads. */
export type SearchedBoxHistories = Omit<SearchBoxHistories, 'replace'>;
/** The texts each of the boxes held before, the newest last. */
export type SearchBoxTexts = Readonly<Record<SearchHistoryBox, readonly string[]>>;

const NO_TEXTS: SearchBoxTexts = { excludes: [], includes: [], pattern: [], replace: [] };

/** The boxes' histories with the texts each held before; `changed` hears of each text that joins. */
export function searchBoxHistories(
	texts: SearchBoxTexts = NO_TEXTS,
	changed: () => void = () => undefined,
): SearchBoxHistories {
	return {
		excludes: new SearchBoxHistory(texts.excludes, changed),
		includes: new SearchBoxHistory(texts.includes, changed),
		pattern: new SearchBoxHistory(texts.pattern, changed),
		replace: new SearchBoxHistory(texts.replace, changed),
	};
}

/** What the boxes of a search hold joins their histories. */
export function addSearched(
	histories: SearchedBoxHistories,
	input: Pick<TextSearchInput, keyof SearchedBoxHistories>,
): void {
	histories.pattern.add(input.pattern);
	histories.excludes.add(input.excludes);
	histories.includes.add(input.includes);
}
