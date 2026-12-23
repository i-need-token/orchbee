import { NO_ROW } from '../graph/graph-rows';
import type { GraphQuery } from './graph-find';
import { rowOfKey, rowTarget, stashKey } from './graph-row-keys';
import type { ReadHistory, ShownHistory } from './shown-history';

/** How many commits are found by the start of their names at most. */
const MOST_NAMED = 2000;
/** From how many digits on a text may name a commit. */
const LEAST_DIGITS = 4;

/** The commits a search finds without Git: by the start of their names, and by what is on them. */
export function findHere(
	history: ReadHistory | null,
	{ author, path, sinceMs, text, untilMs }: GraphQuery,
): ReadonlySet<string> {
	const found = new Set<string>();
	const filtered = author !== null || path !== null || sinceMs !== null || untilMs !== null;
	if (history === null || text === '' || filtered) return found;
	const { graph, index, references } = history;
	const wanted = text.toLowerCase();
	if (wanted.length >= LEAST_DIGITS) {
		for (const row of index.rowsStartingWith(wanted, MOST_NAMED)) found.add(index.nameOf(row));
	}
	for (const { commit, short } of references.all) {
		if (short.toLowerCase().includes(wanted)) found.add(commit);
	}
	for (const { commit, message } of graph.stashes) {
		if (message.toLowerCase().includes(wanted)) found.add(stashKey(commit));
	}
	return found;
}

/** Whether the history that was read has the commit or stash of a row's key. */
function isRead({ graph, index }: ReadHistory, key: string): boolean {
	const target = rowTarget(key);
	if (target.kind === 'commit') return index.rowOf(target.commit) !== NO_ROW;
	return target.kind === 'stash' && graph.stashes.some(({ commit }) => commit === target.commit);
}

/** The rows of what was found, from the top, and how much of it the graph leaves out now. */
export function foundRows(
	history: ShownHistory,
	keys: ReadonlySet<string>,
): { readonly hidden: number; readonly rows: readonly number[] } {
	const known = [...keys].filter((key) => isRead(history, key));
	const rows = known
		.map((key) => rowOfKey(history, key))
		.filter((row) => row !== NO_ROW)
		.sort((one, other) => one - other);
	return { hidden: known.length - rows.length, rows };
}

/** What was found as all that a history shows: commits by their rows, and stashes by their commits. */
export function foundAlone(
	{ index }: ReadHistory,
	keys: ReadonlySet<string>,
): { readonly commits: readonly number[]; readonly stashes: ReadonlySet<string> } {
	const commits: number[] = [];
	const stashes = new Set<string>();
	for (const key of keys) {
		const target = rowTarget(key);
		if (target.kind === 'stash') stashes.add(target.commit);
		else if (target.kind === 'commit') commits.push(index.rowOf(target.commit));
	}
	return { commits, stashes };
}
