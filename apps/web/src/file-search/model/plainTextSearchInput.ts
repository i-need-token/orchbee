import type { TextSearchInput } from './text-search-query';

/** What finds a text as it is: in any case, in every file the exclude settings leave. */
export function plainTextSearchInput(pattern: string): TextSearchInput {
	return {
		caseSensitive: false,
		excludes: '',
		includes: '',
		only: null,
		pattern,
		regex: false,
		useExcludeSettings: true,
		wholeWord: false,
	};
}
