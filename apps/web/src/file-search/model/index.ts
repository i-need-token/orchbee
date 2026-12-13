export { extractQuickOpenRange } from './extractQuickOpenRange';
export type { QuickOpenRange } from './extractQuickOpenRange';
export { FILE_SEARCH_DEFAULT_EXCLUDES } from './file-search-excludes';
export {
	FuzzyItemComparer,
	prepareFuzzyQuery,
	scoreFuzzyItem,
	topItems,
} from './file-fuzzy-scorer';
export type { FuzzyItem, FuzzyItemScore, FuzzyQuery, FuzzyRange } from './file-fuzzy-scorer';
export {
	EMPTY_QUICK_OPEN_HISTORY,
	QUICK_OPEN_HISTORY_LIMIT,
	recordQuickOpenHistory,
	removeQuickOpenHistory,
	scopeQuickOpenHistory,
} from './quick-open-history';
export type { QuickOpenHistory } from './quick-open-history';
export {
	forgetQuickOpenHistory,
	readQuickOpenHistory,
	writeQuickOpenHistory,
} from './quick-open-history-storage';
export { parseQuickOpenLink } from './parseQuickOpenLink';
export type { QuickOpenLink } from './parseQuickOpenLink';
export { plainTextSearchInput } from './plainTextSearchInput';
export { resolveQuickOpenPath } from './resolveQuickOpenPath';
export type { QuickOpenTypedPath } from './resolveQuickOpenPath';
export { sameFileRoot } from './sameFileRoot';
export {
	addSearched,
	REPLACE_HISTORY_DELAY,
	SEARCH_BOX_HISTORY_LIMIT,
	SEARCH_HISTORY_DELAY,
	searchBoxHistories,
} from './search-box-history';
export type {
	SearchBoxHistories,
	SearchBoxHistory,
	SearchBoxTexts,
	SearchedBoxHistories,
	SearchHistoryBox,
} from './search-box-history';
export { compareSearchPaths } from './compareSearchPaths';
export { describeFileFolder } from './describeFileFolder';
export { searchFileTypeGlob, withSearchGlob } from './search-file-types';
export { searchFolderIncludes } from './searchFolderIncludes';
export { foundFileToOpen, isNewFilePath } from './search-new-files';
export { previewTextMatch, textSearchRowPreview } from './text-search-preview';
export type { TextSearchRowPreview } from './text-search-preview';
export { planTextSearch, searchRegexError } from './text-search-query';
export {
	applyTextEdits,
	TextSearchReplacement,
	textLineStarts,
	textOffsetPosition,
	textSpanOffsets,
	withLineEnding,
} from './text-search-replace';
export type { TextSearchEdit } from './text-search-replace';
export type { TextSearchInput, TextSearchPlan } from './text-search-query';
export { seedTextSearchInput } from './seedTextSearchInput';
export type { TextSearchSeed } from './seedTextSearchInput';
export { typedPatternDelay, TYPING_DELAY } from './typed-search-delay';
