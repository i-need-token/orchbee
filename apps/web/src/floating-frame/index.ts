export { useFloatingFrameCoverBox, useFloatingFrameDrop, useFloatingFramePipBox } from './hooks';
export type { FloatingFramePipPlace, FloatingFrameRegionElements } from './hooks';
export {
	closeFloatingFrameMode,
	createFloatingFrameMode,
	openFloatingFrameMode,
	readFloatingFramePipPosition,
	readFloatingFramePipSize,
	transitionFloatingFrameMode,
	writeFloatingFramePipPosition,
	writeFloatingFramePipSize,
} from './model';
export type {
	FloatingFrameMode,
	FloatingFrameModeEvent,
	FloatingFrameNarrowTier,
	FloatingFramePipPosition,
	FloatingFramePipSize,
	FloatingFramePipStorage,
	FloatingFrameTier,
} from './model';
export {
	FloatingFrame,
	FloatingFrameTitleActions,
	frameKeys,
	keepFrameKeys,
	TitleActionButton,
} from './view';
export type { FloatingFrameClose, FloatingFrameFocusRequest, FrameKeysArea } from './view';
