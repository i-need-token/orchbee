export { FILE_OVERLAY_ACTION_IDS, fileOverlayOpenInput } from './file-overlay-actions';
export type { FileOverlayActionCatalog, FileOverlayOpenFile } from './file-overlay-actions';
export {
	fileChangesMoved,
	fileTabMoves,
	fileTabPath,
	fileTabsWithin,
	readFileOverlayPipPosition,
	splitFileTabPath,
	writeFileOverlayPipPosition,
} from './model';
export type { FileChangeSide, FileTabChange } from './file-tab-inputs';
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
	FileOverlayHandle,
	FileOverlayMenuCommand,
	FileOverlayMenuEntry,
	FileOverlayModule,
	FileOverlayRegionElements,
	FileOverlayReplacePreviews,
	FileOverlayShortcutLabels,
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
