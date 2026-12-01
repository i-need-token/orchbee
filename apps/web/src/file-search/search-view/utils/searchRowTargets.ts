import type { TextSearchMatchRow, TextSearchTarget } from '../../text-search';
import { searchTreeKey } from './searchTreeKey';
import type { SearchOrderedRow } from './searchTreeOrder';

/** What the rows of `keys` stand for: a file whole that it or its folder names, else its matches. */
export function searchRowTargets(
	rows: readonly SearchOrderedRow[],
	keys: ReadonlySet<string>,
): readonly TextSearchTarget[] {
	const targets: TextSearchTarget[] = [];
	for (const row of rows) {
		const { item } = row;
		if (item.kind !== 'file') continue;
		if (keys.has(row.key) || row.within.some((key) => keys.has(key))) {
			targets.push({ file: item.file, rows: null });
			continue;
		}
		const chosen = item.file.matches.filter((match: TextSearchMatchRow) =>
			keys.has(searchTreeKey({ file: item.file, kind: 'match', match })),
		);
		if (chosen.length > 0) targets.push({ file: item.file, rows: chosen });
	}
	return targets;
}
