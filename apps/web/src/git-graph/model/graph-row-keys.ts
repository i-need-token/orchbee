import { extraShown, NO_ROW, UNCOMMITTED } from '../graph/graph-rows';
import type { GraphExtra, ShownHistory } from './shown-history';

/** The key of the uncommitted changes' row. */
export const UNCOMMITTED_KEY = 'uncommitted';
const STASH_KEY = 'stash:';
const WORKTREE_KEY = 'worktree:';

/** What a row stands for, whichever row that is. */
export type GraphRowTarget =
	| { readonly commit: string; readonly kind: 'commit' }
	| { readonly commit: string; readonly kind: 'stash' }
	| { readonly kind: 'uncommitted' }
	/** Another working tree's uncommitted changes, by its path. */
	| { readonly kind: 'worktree'; readonly path: string };

/** What the key of a row stands for; a commit's is its full name. */
export function rowTarget(key: string): GraphRowTarget {
	if (key === UNCOMMITTED_KEY) return { kind: 'uncommitted' };
	if (key.startsWith(STASH_KEY)) return { commit: key.slice(STASH_KEY.length), kind: 'stash' };
	return key.startsWith(WORKTREE_KEY)
		? { kind: 'worktree', path: key.slice(WORKTREE_KEY.length) }
		: { commit: key, kind: 'commit' };
}

export function stashKey(commit: string): string {
	return STASH_KEY + commit;
}

function extraKey(extra: GraphExtra): string {
	return extra.kind === 'stash' ? stashKey(extra.stash.commit) : WORKTREE_KEY + extra.worktree.path;
}

/** The key of the row at a place of what shows; null beyond it. */
export function rowKeyAt({ extras, index, rows }: ShownHistory, row: number): string | null {
	const what = rows.shows[row];
	if (what === undefined) return null;
	if (what === UNCOMMITTED) return UNCOMMITTED_KEY;
	const shown = extraShown(what);
	if (shown === null) return index.nameOf(what);
	const extra = extras[shown];
	return extra === undefined ? null : extraKey(extra);
}

/** The row a key stands for in what shows; -1 while it does not. */
export function rowOfKey({ extras, index, rows }: ShownHistory, key: string): number {
	const target = rowTarget(key);
	switch (target.kind) {
		case 'uncommitted':
			return rows.uncommitted;
		case 'commit': {
			const row = index.rowOf(target.commit);
			return row === NO_ROW ? NO_ROW : (rows.rowOfCommit[row] ?? NO_ROW);
		}
		case 'stash':
		case 'worktree': {
			const at = extras.findIndex((extra) => extraKey(extra) === key);
			return at === -1 ? NO_ROW : rows.shows.findIndex((what) => extraShown(what) === at);
		}
	}
}
