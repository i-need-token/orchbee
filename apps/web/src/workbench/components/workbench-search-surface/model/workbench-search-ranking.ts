import { matchSearchItem, searchTerms, type SearchMatch } from '../../../../search-match';
import type { WorkbenchSearchFilter, WorkbenchSearchKind } from '../../../types/workbench-search';
import type {
	WorkbenchSearchArgumentOption,
	WorkbenchSearchResult,
} from './workbench-search-result';

/** The kinds in the order every list groups them, which never changes as the text does. */
const KIND_ORDER: readonly WorkbenchSearchKind[] = [
	'agents',
	'workspaces',
	'actions',
	'settings',
	'files',
];

/** How many results of a kind All lists before a row that shows them all. */
const KIND_CAP = 4;

/** How many results chosen in this run All offers before anything is typed. */
const RECENT_IN_ALL = 5;

/** How many Actions run in this run the Actions filter offers before anything is typed. */
const RECENT_IN_ACTIONS = 3;

/** Where a result that waits for nobody stands among the Agents that wait. */
const NOT_WAITING = 3;

/** A section's label: one Search names, or a category already in the window's language. */
export type WorkbenchSearchHeading =
	| { readonly kind: 'category'; readonly label: string }
	| {
			readonly kind: 'section';
			readonly section: WorkbenchSearchSection;
	  };

type WorkbenchSearchSection = 'recent' | 'suggested' | 'top' | 'waiting' | WorkbenchSearchKind;

/** Where a text that matched nothing can still be looked for: the terminal in focus, the files. */
export type WorkbenchSearchFindPlace = 'files' | 'terminal';

/** One row of Search's list, before it is drawn. */
export type WorkbenchSearchEntry =
	| { readonly heading: WorkbenchSearchHeading; readonly kind: 'heading' }
	| {
			readonly kind: 'result';
			readonly match: SearchMatch;
			readonly result: WorkbenchSearchResult;
			/** Whether the row says what its section's label already does, as an Action's category. */
			readonly showsDescription: boolean;
	  }
	/** Shows every result of a kind, as its filter does: how many there are. */
	| { readonly count: number; readonly kind: 'show-all'; readonly of: WorkbenchSearchKind }
	/** Searches every kind for the text, which matched none in this filter: how many can run. */
	| { readonly count: number; readonly kind: 'search-all' }
	/** Says that the text matched nothing in a filter. */
	| { readonly in: WorkbenchSearchFilter; readonly kind: 'no-match' }
	/** Looks for the text, which matched nothing anywhere, in another place. */
	| { readonly kind: 'find'; readonly place: WorkbenchSearchFindPlace }
	/** Says what a kind's results still wait for, or why they did not come. */
	| { readonly kind: 'status'; readonly status: WorkbenchSearchKindStatus }
	/** Says that the Files filter lists only the first of the files that match: how many it lists. */
	| { readonly count: number; readonly kind: 'limited' };

/** Why a kind's results are not all there while text is typed, which shows in the kind's place. */
export type WorkbenchSearchKindStatus =
	/** Its provider still searches: the provider's name. */
	| { readonly kind: 'loading'; readonly provider: string; readonly providerId: string }
	| { readonly kind: 'failed'; readonly provider: string; readonly providerId: string }
	/**
	 * The machine the files stand on is not connected: its name. The files are searched as soon as
	 * it connects.
	 */
	| { readonly kind: 'offline'; readonly machine: string };

export interface WorkbenchSearchListing {
	/** How many results each kind matched that can run, while text is typed; null while none is. */
	readonly counts: ReadonlyMap<WorkbenchSearchKind, number> | null;
	readonly entries: readonly WorkbenchSearchEntry[];
	/**
	 * The result the list highlights before the keys move it, where that is not its first: the
	 * Workspace shown before the current one; null for the first.
	 */
	readonly preferredId: string | null;
	/** How many results that can run the list holds, while text is typed; null while none is. */
	readonly total: number | null;
}

interface ListWorkbenchSearchOptions {
	/** Whether more files match than their provider listed, which the Files filter then says. */
	readonly filesLimited: boolean;
	readonly filter: WorkbenchSearchFilter;
	/** Where `All` offers to look for a text that matched nothing, in this order. */
	readonly finds: readonly WorkbenchSearchFindPlace[];
	/** The filters the window offers; a filter's fallback offers only those. */
	readonly offered: readonly WorkbenchSearchFilter[];
	/** The text to match, without a leading `>` that chose the Actions filter. */
	readonly query: string;
	/** The results chosen in this run, the latest first. */
	readonly recent: readonly string[];
	readonly results: readonly WorkbenchSearchResult[];
	/**
	 * Why a kind's results are not all there: still coming, or failed. Its place in the list says so,
	 * rather than that nothing matched.
	 */
	readonly statuses: ReadonlyMap<WorkbenchSearchKind, WorkbenchSearchKindStatus>;
}

interface Ranked {
	readonly match: SearchMatch;
	readonly result: WorkbenchSearchResult;
}

/** Whether a result can run now. */
function isWorkbenchSearchResultEnabled(result: WorkbenchSearchResult): boolean {
	return result.availability.kind === 'enabled';
}

/**
 * The rows Search lists for a filter and its text. Unsearched, a filter offers what is likely
 * wanted first; searched, each result matches its own part of the text, and what the text names
 * whole ranks first, then results rank by how well they match, then by an Agent waiting for the
 * person, then by having been used in this run, then by their kind, then by the shorter name, then
 * by their own order. All shows the best result that is no file first, then each kind in its fixed
 * place, a few of each; a result that cannot run shows only where the text matched it, after those
 * that can. A kind whose results are still coming or failed says so in its place.
 */
export function listWorkbenchSearch({
	filesLimited,
	filter,
	finds,
	offered,
	query,
	recent,
	results,
	statuses,
}: ListWorkbenchSearchOptions): WorkbenchSearchListing {
	const terms = searchTerms(query);
	if (terms.length === 0) {
		const entries = unsearchedEntries(filter, results, recent);
		return {
			counts: null,
			entries,
			preferredId: filter === 'workspaces' ? afterCurrent(entries) : null,
			total: null,
		};
	}
	const termsOf = resultTerms(terms);
	const compare = comparing(recent);
	const ranked = new Map<WorkbenchSearchKind, readonly Ranked[]>();
	for (const kind of KIND_ORDER) {
		const matched = results.flatMap((result) => {
			if (result.kind !== kind) return [];
			const match = matchResult(result, termsOf(result));
			return match === null ? [] : [{ match, result }];
		});
		ranked.set(kind, runnableFirst(matched.sort(compare)));
	}
	const counts = new Map(
		KIND_ORDER.map((kind) => [
			kind,
			(ranked.get(kind) ?? []).filter((each) => isWorkbenchSearchResultEnabled(each.result)).length,
		]),
	);
	const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
	if (filter === 'all') {
		const entries = allEntries(ranked, compare, statuses);
		return {
			counts,
			entries:
				entries.length > 0
					? entries
					: [
							{ in: 'all', kind: 'no-match' },
							...finds.map((place) => ({ kind: 'find' as const, place })),
						],
			preferredId: null,
			total,
		};
	}
	const matched = ranked.get(filter) ?? [];
	const entries: WorkbenchSearchEntry[] = matched.map((each) => resultEntry(each, true));
	const status = statuses.get(filter);
	if (filter === 'files' && filesLimited && matched.length > 0) {
		entries.push({ count: matched.length, kind: 'limited' });
	}
	if (status !== undefined) {
		entries.push({ kind: 'status', status });
	} else if (matched.length === 0) {
		entries.push({ in: filter, kind: 'no-match' });
		if (offered.includes('all')) entries.push({ count: total, kind: 'search-all' });
	}
	return { counts, entries, preferredId: null, total: counts.get(filter) ?? 0 };
}

/** The options of an Action's choice that match the text, best first; all of them unsearched. */
export function matchWorkbenchSearchOptions(
	options: readonly WorkbenchSearchArgumentOption[],
	query: string,
): readonly { readonly match: SearchMatch; readonly option: WorkbenchSearchArgumentOption }[] {
	const terms = searchTerms(query);
	const matched = options.flatMap((option, order) => {
		const match = matchSearchItem(
			{ aliases: option.keywords, detail: option.description, name: option.label },
			terms,
		);
		return match === null ? [] : [{ match, option, order }];
	});
	return matched
		.sort((left, right) => left.match.score - right.match.score || left.order - right.order)
		.map(({ match, option }) => ({ match, option }));
}

function searchItem(result: WorkbenchSearchResult) {
	return {
		aliases: result.aliases,
		alternateName: result.alternateLabel,
		detail: result.description,
		name: result.label,
		path: result.path,
	};
}

/** The terms each result matches: those of its own part of the text, else the text's. */
function resultTerms(
	terms: readonly string[],
): (result: WorkbenchSearchResult) => readonly string[] {
	const parts = new Map<string, readonly string[]>();
	return ({ query }) => {
		if (query === undefined) return terms;
		let part = parts.get(query);
		if (part === undefined) {
			part = searchTerms(query);
			parts.set(query, part);
		}
		return part;
	};
}

/** How a result matches its terms; one the text names whole matches whole, whatever they are. */
function matchResult(result: WorkbenchSearchResult, terms: readonly string[]): SearchMatch | null {
	if (result.named !== true) return matchSearchItem(searchItem(result), terms);
	const detail = result.description ?? '';
	return {
		alternateName: null,
		detail: detail === '' ? [] : [[0, detail.length]],
		name: [[0, result.label.length]],
		score: 0,
	};
}

function comparing(recent: readonly string[]): (left: Ranked, right: Ranked) => number {
	const recency = recencyOf(recent);
	return (left, right) =>
		namedOf(left.result) - namedOf(right.result) ||
		left.match.score - right.match.score ||
		waitingOf(left.result) - waitingOf(right.result) ||
		recency(left.result) - recency(right.result) ||
		KIND_ORDER.indexOf(left.result.kind) - KIND_ORDER.indexOf(right.result.kind) ||
		left.result.label.length - right.result.label.length ||
		left.result.order - right.result.order ||
		compareText(left.result.id, right.result.id);
}

/** A result's place among those used in this run, the latest first; after them all if unused. */
function recencyOf(recent: readonly string[]): (result: WorkbenchSearchResult) => number {
	return (result) => {
		const place = recent.indexOf(result.id);
		return place < 0 ? recent.length : place;
	};
}

function waitingOf(result: WorkbenchSearchResult): number {
	return result.waiting ?? NOT_WAITING;
}

/** What the text names whole comes before every match. */
function namedOf(result: WorkbenchSearchResult): number {
	return result.named === true ? 0 : 1;
}

/** Results that can run before those that cannot, each in their order. */
function runnableFirst(ranked: readonly Ranked[]): readonly Ranked[] {
	const enabled = (each: Ranked): boolean => isWorkbenchSearchResultEnabled(each.result);
	return [...ranked.filter(enabled), ...ranked.filter((each) => !enabled(each))];
}

/**
 * All's searched rows: the top hit, then each kind's first few, and a row that shows them all while
 * more of the kind can run; what cannot run waits in the kind's own filter. A kind still coming or
 * failed says so under its label.
 */
function allEntries(
	ranked: ReadonlyMap<WorkbenchSearchKind, readonly Ranked[]>,
	compare: (left: Ranked, right: Ranked) => number,
	statuses: ReadonlyMap<WorkbenchSearchKind, WorkbenchSearchKindStatus>,
): readonly WorkbenchSearchEntry[] {
	// A file comes last, often late, so it never takes the first row from what is already there.
	const top =
		KIND_ORDER.filter((kind) => kind !== 'files')
			.flatMap((kind) => {
				const best = (ranked.get(kind) ?? [])[0];
				return best !== undefined && isWorkbenchSearchResultEnabled(best.result) ? [best] : [];
			})
			.sort(compare)[0] ?? null;
	const entries: WorkbenchSearchEntry[] =
		top === null ? [] : [section('top'), resultEntry(top, true)];
	for (const kind of KIND_ORDER) {
		const all = ranked.get(kind) ?? [];
		const rest = all.filter((each) => each !== top);
		const status = statuses.get(kind);
		if (rest.length === 0 && status === undefined) continue;
		const shown = rest.slice(0, KIND_CAP);
		entries.push(section(kind), ...shown.map((each) => resultEntry(each, true)));
		const runnable = all.filter((each) => isWorkbenchSearchResultEnabled(each.result)).length;
		const shownRunnable =
			shown.filter((each) => isWorkbenchSearchResultEnabled(each.result)).length +
			(top !== null && top.result.kind === kind ? 1 : 0);
		if (runnable > shownRunnable) entries.push({ count: runnable, kind: 'show-all', of: kind });
		if (status !== undefined) entries.push({ kind: 'status', status });
	}
	return entries;
}

/** What a filter offers before anything is typed. */
function unsearchedEntries(
	filter: WorkbenchSearchFilter,
	results: readonly WorkbenchSearchResult[],
	recent: readonly string[],
): readonly WorkbenchSearchEntry[] {
	const runnable = results.filter(isWorkbenchSearchResultEnabled);
	switch (filter) {
		case 'all': {
			const waiting = byWaiting(runnable.filter((result) => result.waiting !== undefined));
			// What the person is in now, or what already waits above, is no place to go back to.
			const recentResults = chosen(
				runnable.filter((result) => result.current !== true && result.waiting === undefined),
				recent,
			).slice(0, RECENT_IN_ALL);
			const suggested = runnable
				.filter((result) => result.suggestion !== undefined && !recentResults.includes(result))
				.sort((left, right) => (left.suggestion ?? 0) - (right.suggestion ?? 0));
			return [
				...titled('waiting', waiting),
				...titled('recent', recentResults),
				...titled('suggested', suggested),
			];
		}
		case 'actions':
		case 'settings': {
			const ofKind = runnable.filter((result) => result.kind === filter);
			const recentResults =
				filter === 'actions' ? chosen(ofKind, recent).slice(0, RECENT_IN_ACTIONS) : [];
			return [
				...titled('recent', recentResults),
				...byCategory(ofKind.filter((result) => !recentResults.includes(result))),
			];
		}
		case 'agents':
			return byWaiting(runnable.filter((result) => result.kind === filter)).map((result) =>
				plainEntry(result, true),
			);
		case 'workspaces': {
			// The current Workspace first, then those shown most recently, as Alt+Tab lists windows.
			const recency = recencyOf(recent);
			const current = (result: WorkbenchSearchResult): number => (result.current === true ? 0 : 1);
			return runnable
				.filter((result) => result.kind === filter)
				.sort(
					(left, right) =>
						current(left) - current(right) ||
						recency(left) - recency(right) ||
						left.order - right.order,
				)
				.map((result) => plainEntry(result, true));
		}
		case 'files':
			// The files the overlay showed in this run, the latest first, as their provider lists them,
			// less the one it shows now.
			return titled(
				'recent',
				runnable.filter((result) => result.kind === filter && result.current !== true),
			);
	}
}

/** Agents that wait for the person first, the most urgent first, then the rest; each in its order. */
function byWaiting(results: readonly WorkbenchSearchResult[]): readonly WorkbenchSearchResult[] {
	return [...results].sort(
		(left, right) => waitingOf(left) - waitingOf(right) || left.order - right.order,
	);
}

/**
 * The result after the current one at the list's top, which the Workspaces filter highlights first,
 * so Enter goes back to where the person was; null where the list starts elsewhere.
 */
function afterCurrent(entries: readonly WorkbenchSearchEntry[]): string | null {
	const results = entries.flatMap((entry) => (entry.kind === 'result' ? [entry.result] : []));
	return results[0]?.current === true ? (results[1]?.id ?? null) : null;
}

/** The results chosen in this run, the latest first. */
function chosen(
	results: readonly WorkbenchSearchResult[],
	recent: readonly string[],
): readonly WorkbenchSearchResult[] {
	return recent.flatMap((id) => results.filter((result) => result.id === id));
}

/** Results under their categories, in the categories' order, each without saying its category. */
function byCategory(results: readonly WorkbenchSearchResult[]): readonly WorkbenchSearchEntry[] {
	const categories = new Map<string, WorkbenchSearchResult[]>();
	const ordered = [...results].sort(
		(left, right) => left.groupOrder - right.groupOrder || left.order - right.order,
	);
	for (const result of ordered) {
		const category = categories.get(result.groupId);
		if (category === undefined) categories.set(result.groupId, [result]);
		else category.push(result);
	}
	return [...categories.values()].flatMap((category) => {
		const [first] = category;
		return first === undefined
			? []
			: [
					{ heading: { kind: 'category', label: first.groupLabel }, kind: 'heading' } as const,
					...category.map((result) => plainEntry(result, false)),
				];
	});
}

function titled(
	name: 'recent' | 'suggested' | 'waiting',
	results: readonly WorkbenchSearchResult[],
): readonly WorkbenchSearchEntry[] {
	return results.length === 0
		? []
		: [section(name), ...results.map((result) => plainEntry(result, true))];
}

function section(name: WorkbenchSearchSection): WorkbenchSearchEntry {
	return { heading: { kind: 'section', section: name }, kind: 'heading' };
}

const UNMATCHED: SearchMatch = { alternateName: null, detail: [], name: [], score: 0 };

function plainEntry(
	result: WorkbenchSearchResult,
	showsDescription: boolean,
): WorkbenchSearchEntry {
	return { kind: 'result', match: UNMATCHED, result, showsDescription };
}

function resultEntry({ match, result }: Ranked, showsDescription: boolean): WorkbenchSearchEntry {
	return { kind: 'result', match, result, showsDescription };
}

function compareText(left: string, right: string): number {
	if (left < right) return -1;
	if (left > right) return 1;
	return 0;
}
