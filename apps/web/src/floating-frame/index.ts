export { useFloatingFrameCover, useFloatingFrameDrop } from './hooks';
export type { FloatingFramePipPlace } from './hooks';
export {
	closeFloatingFrameMode,
	createFloatingFrameMode,
	FLOATING_FRAME_PIP_LOWER_POSITION,
	floatingFrameClearOfFileBar,
	floatingFrameKeptBox,
	floatingFrameOpenBox,
	floatingFramePipAside,
	floatingFramePipSize,
	forgetFloatingFrameBoxes,
	isMostlyUnderFloatingFrame,
	openFloatingFrameMode,
	readFloatingFrameBoxes,
	readFloatingFramePipPosition,
	readFloatingFramePipSize,
	transitionFloatingFrameMode,
	writeFloatingFrameBox,
	writeFloatingFramePipPosition,
	writeFloatingFramePipSize,
} from './model';
export type {
	FloatingFrameBox,
	FloatingFrameBoxes,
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
