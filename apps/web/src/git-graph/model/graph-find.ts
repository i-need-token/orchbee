import type { GitCommitSearch } from '../../file-session';

/** What a typed search asks for: words for messages, names and hashes, and what its filters say. */
export interface GraphQuery {
	readonly author: string | null;
	readonly path: string | null;
	readonly sinceMs: number | null;
	readonly text: string;
	readonly untilMs: number | null;
}

/** A filter a search may hold, typed as `author:name`. */
export const GRAPH_FILTERS = ['author', 'file', 'after', 'before'] as const;
export type GraphFilter = (typeof GRAPH_FILTERS)[number];

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE = /^(\d{4})-(\d{1,2})-(\d{1,2})$/u;
/** `author:name`, or with quotes around a value that holds spaces. */
const TOKEN = /(?:^|\s)(author|file|after|before):(?:"([^"]*)"|(\S*))/gu;

/** The start of a day typed as `2026-12-31`, in this computer's time; null for anything else. */
function dayStart(text: string): number | null {
	const match = DATE.exec(text);
	if (match === null) return null;
	const [, year, month, day] = match.map(Number);
	const time = new Date(year ?? 0, (month ?? 1) - 1, day ?? 1).getTime();
	return Number.isNaN(time) ? null : time;
}

/** Reads a typed search: its filters, and the rest as the text to look for. */
export function parseGraphQuery(typed: string): GraphQuery {
	const filters = new Map<string, string>();
	const text = typed
		.replace(TOKEN, (_, filter: string, quoted: string | undefined, plain: string | undefined) => {
			filters.set(filter, quoted ?? plain ?? '');
			return ' ';
		})
		.replace(/\s+/gu, ' ')
		.trim();
	const value = (filter: GraphFilter): string | null => filters.get(filter) || null;
	const until = dayStart(value('before') ?? '');
	return {
		author: value('author'),
		path: value('file'),
		sinceMs: dayStart(value('after') ?? ''),
		text,
		// The day named counts as a whole.
		untilMs: until === null ? null : until + DAY_MS - 1,
	};
}

/** A typed search with one filter set, and where in it the filter's value stands. */
export function withGraphFilter(
	typed: string,
	filter: GraphFilter,
	value: string,
): { readonly from: number; readonly text: string; readonly to: number } {
	const rest = typed
		.replace(TOKEN, (token, name: string) => (name === filter ? ' ' : token))
		.replace(/\s+/gu, ' ')
		.trim();
	// Quotes hold a value with spaces, or one still to be typed.
	const quote = value === '' || /\s/u.test(value) ? '"' : '';
	const before = `${rest === '' ? '' : `${rest} `}${filter}:${quote}`;
	return { from: before.length, text: before + value + quote, to: before.length + value.length };
}

/** The search for the history of one file or folder, by its path in the repository, with slashes. */
export function graphFileSearch(path: string): string {
	return withGraphFilter('', 'file', `/${path}`).text;
}

/** Whether a search asks for every file whose path holds a text, which Git may take minutes for. */
export function searchesManyFiles({ path }: GraphQuery): boolean {
	return path !== null && !path.startsWith('/');
}

/** Whether a search asks for anything. */
export function isGraphQueryEmpty(query: GraphQuery): boolean {
	const { author, path, sinceMs, text, untilMs } = query;
	return text === '' && author === null && path === null && sinceMs === null && untilMs === null;
}

/**
 * What Git searches for: the text in messages, and in authors' names as well, which are two searches
 * whose finds count together.
 */
export function graphSearches(query: GraphQuery): readonly GitCommitSearch[] {
	const { author, path, sinceMs, text, untilMs } = query;
	const filters = {
		...(author === null ? {} : { author }),
		...(path === null ? {} : { path }),
		...(sinceMs === null ? {} : { sinceMs }),
		...(untilMs === null ? {} : { untilMs }),
	};
	if (text === '') return [filters];
	const inMessages = { ...filters, text };
	return author === null ? [inMessages, { ...filters, author: text }] : [inMessages];
}
