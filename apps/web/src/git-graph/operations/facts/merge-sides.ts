import type { ReadHistory } from '../../model/shown-history';
import { parentRows, type GraphPoint } from './graph-points';

/** One side of a merge: the changes that came in from the other. */
export interface MergeSide {
	/** The branch the changes came from, as the merge's message names it; null where it does not. */
	readonly from: string | null;
	/** The branch they came into. */
	readonly into: string | null;
	/** Which parent they are taken against, from 1, as Git counts them. */
	readonly mainline: number;
	/** That parent, by name. */
	readonly parent: string;
}

/** How Git, and GitHub, word the merge of a branch. */
const MERGED =
	/^Merge (?:remote-tracking )?(?:branch|commit|tag) '(?<name>[^']+)'(?: of \S+)?(?: into (?<into>\S+))?$/u;
const PULLED = /^Merge pull request #\d+ from [^/\s]+\/(?<name>\S+)$/u;

/** The branch a merge's message says it brought in, and the one it says it was made on. */
export function mergedNames(subject: string): {
	readonly from: string | null;
	readonly into: string | null;
} {
	const { into, name } = (MERGED.exec(subject) ?? PULLED.exec(subject))?.groups ?? {};
	return { from: name ?? null, into: into ?? null };
}

/** The sides of a merge, the usual one first; none for any other commit. */
export function mergeSides(
	history: ReadHistory,
	{ row }: GraphPoint,
	subject: string | null,
): readonly MergeSide[] {
	const parents = parentRows(history, row);
	if (parents.length < 2) return [];
	const { from, into } = mergedNames(subject ?? '');
	return parents
		.filter((parent) => parent >= 0)
		.map((parent, place) => ({
			// What the first parent lacks came from the branch merged in, and the other way round.
			from: place === 0 ? from : into,
			into: place === 0 ? into : from,
			mainline: parents.indexOf(parent) + 1,
			parent: history.index.nameOf(parent),
		}));
}
