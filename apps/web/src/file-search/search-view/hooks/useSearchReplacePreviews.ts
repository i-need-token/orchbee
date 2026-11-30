import { useEffect } from 'react';

import type { TextSearchReplacement } from '../../model';
import { replacedTextPreview, type FileTextSearch, type TextSearchGroup } from '../../text-search';
import type { SearchViewReplacePreviews } from '../types/search-view-ports';

function fileOf(groups: readonly TextSearchGroup[], key: string) {
	for (const group of groups) {
		const file = group.files.find((each) => each.key === key);
		if (file !== undefined) return file;
	}
	return null;
}

/**
 * Gives the Workspace's replace previews what the view would replace while it shows its results,
 * as VS Code's replace preview follows the search model: a file's text with each match its text
 * still holds replaced as Replace would replace it, by what the replace box held last while it
 * hides, as VS Code keeps its replace string.
 */
export function useSearchReplacePreviews(
	search: FileTextSearch | null,
	previews: SearchViewReplacePreviews | null,
): void {
	useEffect(() => {
		if (search === null || previews === null || !search.replaces) return undefined;
		// The replacement the box held last, for the search it was read for.
		let kept: { readonly replacement: TextSearchReplacement; readonly serial: number } | null =
			null;
		return previews.provide({
			files: () =>
				new Set(search.state.groups.flatMap((group) => group.files.map(({ key }) => key))),
			generation: () => search.state.serial,
			replaced: (key, text) => {
				const { groups, replacement, serial } = search.state;
				if (replacement !== null) kept = { replacement, serial };
				const shown = replacement ?? (kept?.serial === serial ? kept.replacement : null);
				const file = fileOf(groups, key);
				return file === null || shown === null ? null : replacedTextPreview(file, shown, text);
			},
			subscribe: search.subscribe,
		});
	}, [previews, search]);
}
