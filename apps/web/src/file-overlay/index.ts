export {
	FILE_OVERLAY_ACTION_IDS,
	FILE_OVERLAY_GIT_ACTION_IDS,
	FILE_OVERLAY_QUICK_DIFF_ACTION_IDS,
	fileOverlayOpenInput,
} from './file-overlay-actions';
export type { FileOverlayActionCatalog, FileOverlayOpenFile } from './file-overlay-actions';
export {
	fileChangesMoved,
	fileTabFile,
	fileTabId,
	fileTabMoves,
	fileTabPath,
	fileTabTitle,
	fileTabsWithin,
	readFileOverlayPipPosition,
	splitFileTabPath,
	writeFileOverlayPipPosition,
} from './model';
export type { FileChangeSide, FileTabChange, FileTabCommitMessageInput } from './file-tab-inputs';
export type {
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
	FileOverlayMenuCommand,
	FileOverlayMenuEntry,
	FileOverlayModule,
	FileOverlayQuickDiffVersions,
	FileOverlayRegionElements,
	FileOverlayReplacePreviews,
	FileOverlayShortcutLabels,
	FileOverlayStagedText,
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
	FileTabTextDocument,
} from './workspace-stores';
