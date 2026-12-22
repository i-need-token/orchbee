export { useFloatingFrameCoverBox, useFloatingFrameDrop } from './hooks';
export type { FloatingFramePipPlace, FloatingFrameRegionElements } from './hooks';
export {
	closeFloatingFrameMode,
	createFloatingFrameMode,
	FLOATING_FRAME_PIP_LOWER_POSITION,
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
