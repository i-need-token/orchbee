export { fileBreadcrumbs, fileBreadcrumbsPath } from './file-breadcrumbs';
export type { FileBreadcrumb } from './file-breadcrumbs';
export { readFileBreadcrumbs, writeFileBreadcrumbs } from './file-breadcrumbs-storage';
export { createFileOverlayState, transitionFileOverlay } from './file-overlay-state';
export type { FileOverlayEffect, FileOverlayEvent, FileOverlayState } from './file-overlay-state';
export {
	forgetFileOverlayTabs,
	keepFileOverlayOwnViews,
	readFileOverlayTabs,
	takeFileOverlayTabs,
	writeFileOverlayTabs,
} from './file-overlay-tabs-storage';
export {
	fileTabComparison,
	fileTabFile,
	fileTabId,
	fileTabPath,
	fileTabSide,
	isFileTabChangeList,
	isFileTabInRow,
	isReadonlyFileTab,
	selectedFileTabs,
	shownFileTabs,
	unsavedFileTabs,
} from './file-tabs';
export {
	fileChangesMoved,
	fileTabMoves,
	fileTabsWithin,
	unsavedFileTabsWithin,
} from './file-tab-moves';
export type { FileTabMove } from './file-tab-moves';
export type {
	ClosedFileTab,
	FileTab,
	FileTabChosenEditor,
	FileTabContentSync,
	FileTabs,
	FileTabSelection,
} from './file-tabs';
export { encodeFileContentEditor, fileContentTab } from './file-content-editor';
export { DEFAULT_FILE_OVERLAY_DIFF_VIEW } from './file-overlay-diff-view';
export type { FileOverlayDiffFileList, FileOverlayDiffView } from './file-overlay-diff-view';
export {
	readFileOverlayDiffView,
	writeFileOverlayDiffView,
} from './file-overlay-diff-view-storage';
export { fileTabIcon } from './fileTabIcon';
export { fileTabSaveName } from './fileTabSaveName';
export { fileTabTooltip } from './fileTabTooltip';
export { UNTITLED_FILE_LINE_LENGTH, untitledFileWords } from './untitled-file-words';
export { isSearchEditorPath } from './isSearchEditorPath';
export { unsavedListedTabs } from './unsavedListedTabs';
export { readFileOverlayPreviews, writeFileOverlayPreviews } from './file-overlay-preview-storage';
export {
	fileComparisonDescriptions,
	fileFolderDescriptions,
	splitFileTabPath,
} from './file-tab-labels';
export type { FileFolderTab } from './file-tab-labels';
export { fileComparisonTab, fileTabDescription } from './file-tab-description';
