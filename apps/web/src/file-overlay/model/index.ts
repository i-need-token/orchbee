export { createFileOverlayState, transitionFileOverlay } from './file-overlay-state';
export type { FileOverlayEffect, FileOverlayEvent, FileOverlayState } from './file-overlay-state';
export {
	forgetFileOverlayTabs,
	readFileOverlayTabs,
	writeFileOverlayTabs,
} from './file-overlay-tabs-storage';
export type { FileOverlayTabsStorage } from './file-overlay-tabs-storage';
export { fileTabFile, fileTabId, fileTabPath, fileTabTitle, unsavedFileTabs } from './file-tabs';
export { fileChangesMoved, fileTabMoves, fileTabsWithin } from './file-tab-moves';
export type { FileTabMove } from './file-tab-moves';
export type { FileTab } from './file-tabs';
export { fileOverlayCover } from './fileOverlayCover';
export type { FileOverlayBox, FileOverlayRegions } from './fileOverlayCover';
export { fileOverlayEdgeTier } from './fileOverlayEdgeTier';
export { fileOverlayPipBox, fileOverlayPipPosition, moveFileOverlayPip } from './file-overlay-pip';
export type { FileOverlayPipPosition } from './file-overlay-pip';
export {
	readFileOverlayPipPosition,
	writeFileOverlayPipPosition,
} from './file-overlay-pip-storage';
export type { FileOverlayPipStorage } from './file-overlay-pip-storage';
export type { FileOverlayNarrowTier } from './overlay-mode';
export { fileTabLabels, splitFileTabPath } from './file-tab-labels';
