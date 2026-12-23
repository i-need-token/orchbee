import type { ReadHistory } from '../../model/shown-history';
import { parentRows } from './graph-points';

/** The commits that become one, the latest first: those chosen, or one and the one below it. */
export function combinedCommits(
	history: ReadHistory,
	chosen: readonly string[],
): readonly string[] {
	const { index } = history;
	const commits = [...chosen].sort((one, other) => index.rowOf(one) - index.rowOf(other));
	const [only, ...others] = commits;
	if (only === undefined || others.length > 0) return commits;
	const [parent = -1] = parentRows(history, index.rowOf(only));
	return parent < 0 ? commits : [only, index.nameOf(parent)];
}
