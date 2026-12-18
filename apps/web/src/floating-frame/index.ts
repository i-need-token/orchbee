export { useFloatingFrameCoverBox, useFloatingFrameDrop, useFloatingFramePipBox } from './hooks';
export type { FloatingFramePipPlace, FloatingFrameRegionElements } from './hooks';
export {
	closeFloatingFrameMode,
	createFloatingFrameMode,
	openFloatingFrameMode,
	readFloatingFrameInsets,
	readFloatingFramePipPosition,
	readFloatingFramePipSize,
	transitionFloatingFrameMode,
	writeFloatingFrameInsets,
	writeFloatingFramePipPosition,
	writeFloatingFramePipSize,
} from './model';
export type {
	FloatingFrameInsets,
	FloatingFrameMode,
	FloatingFrameModeEvent,
	FloatingFramePipPosition,
	FloatingFramePipSize,
	FloatingFrameStorage,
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
