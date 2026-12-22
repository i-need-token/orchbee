export { useFloatingFrameCover, useFloatingFrameDrop } from './hooks';
export type { FloatingFramePipPlace } from './hooks';
export {
	closeFloatingFrameMode,
	createFloatingFrameMode,
	FLOATING_FRAME_PIP_LOWER_POSITION,
	floatingFramePipAside,
	floatingFramePipSize,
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
	FloatingFrameBox,
	FloatingFrameInsets,
	FloatingFrameMode,
	FloatingFrameModeEvent,
	FloatingFramePipPosition,
	FloatingFramePipSize,
	FloatingFrameStorage,
	FloatingFrameTier,
} from './model';
export { measureFloatingFrameRegions } from './utils';
export type { FloatingFrameRegionElements } from './utils';
export {
	FloatingFrame,
	FloatingFrameScrim,
	FloatingFrameTitleActions,
	frameKeys,
	keepFrameKeys,
	TitleActionButton,
} from './view';
export type { FloatingFrameClose, FloatingFrameFocusRequest, FrameKeysArea } from './view';
