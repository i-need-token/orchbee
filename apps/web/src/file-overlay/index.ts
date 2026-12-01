export {
	FILE_OVERLAY_ACTION_IDS,
	FILE_OVERLAY_DIFF_ACTION_IDS,
	FILE_OVERLAY_GIT_ACTION_IDS,
	FILE_OVERLAY_LOCAL_HISTORY_ACTION_IDS,
	FILE_OVERLAY_MARKDOWN_ACTION_IDS,
	FILE_OVERLAY_QUICK_DIFF_ACTION_IDS,
	fileOverlayLocalHistoryInput,
	fileOverlayOpenInput,
} from './file-overlay-actions';
export type {
	FileOverlayActionCatalog,
	FileOverlayLocalHistoryInput,
	FileOverlayOpenFile,
} from './file-overlay-actions';
export {
	fileChangesMoved,
	fileTabFile,
	fileTabId,
	fileTabMoves,
	fileTabPath,
	fileTabSaveName,
	fileTabsWithin,
	isSearchEditorPath,
	readFileOverlayDiffView,
	readFileOverlayPipPosition,
	splitFileTabPath,
	unsavedFileTabsWithin,
	writeFileOverlayDiffView,
	writeFileOverlayPipPosition,
} from './model';
export type {
	FileChangeSide,
	FileTabChange,
	FileTabChangeInput,
	FileTabCommitMessageInput,
	FileTabSearch,
	FileTabSearchEditorInput,
	FileTabSearchFileInput,
	FileTabSide,
	FileTabStashDiff,
} from './file-tab-inputs';
export { fileTabName } from './fileTabName';
export type {
	FileOverlayDiffView,
	FileOverlayEvent,
	FileOverlayPipPosition,
	FileOverlayPipStorage,
	FileOverlayState,
	FileTab,
} from './model';
export { loadFileOverlay } from './view';
export type {
	FileOverlayChange,
	FileOverlayChanges,
	FileOverlayCommandSource,
	FileOverlayCommands,
	FileOverlayEditorHost,
	FileOverlayFileChanges,
	FileOverlayHandle,
	FileOverlayMarkdownLinks,
	FileOverlayMarkdownTarget,
	FileOverlayMenuCommand,
	FileOverlayMenuEntry,
	FileOverlayModule,
	FileOverlayPlace,
	FileOverlayQuickDiffVersions,
	FileOverlayRegionElements,
	FileOverlayReplacePreviews,
	FileOverlayShortcutLabels,
	FileOverlayStagedText,
	FileOverlayStashCommand,
	FileOverlayTitleActions,
	FileOverlayTitleButton,
	FileSaveDecision,
	FileSaveQuestionProps,
} from './view';
export {
	dispatchFileOverlayEvent,
	FileOverlayRegistry,
	FileTabContentRegistry,
} from './workspace-stores';
export type {
	FileOverlayStore,
	FileTabContentPort,
	FileTabContents,
	FileTabOpenings,
	FileTabSearchEditor,
	FileTabSearchEditorFactory,
	FileTabSearchEditorProps,
	FileTabSearchResults,
	FileTabTextDocument,
} from './workspace-stores';
