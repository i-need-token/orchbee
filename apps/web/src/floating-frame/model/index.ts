export {
	closeFloatingFrameMode,
	createFloatingFrameMode,
	openFloatingFrameMode,
	transitionFloatingFrameMode,
} from './floating-frame-mode';
export type {
	FloatingFrameMode,
	FloatingFrameModeEvent,
	FloatingFrameTier,
} from './floating-frame-mode';
export {
	FLOATING_FRAME_HANDLES,
	floatingFrameClearOfFileBar,
	floatingFrameKeptBox,
	floatingFrameOpenBox,
	floatingFrameRoom,
	isMostlyUnderFloatingFrame,
	moveFloatingFrame,
	resizeFloatingFrame,
} from './floating-frame-box';
export type { FloatingFrameHandle } from './floating-frame-box';
export {
	FLOATING_FRAME_PIP_LOWER_POSITION,
	floatingFramePipAside,
	floatingFramePipBox,
	floatingFramePipOfferBox,
	floatingFramePipPosition,
	floatingFramePipSize,
	moveFloatingFramePip,
	resizeFloatingFramePip,
} from './floating-frame-pip';
export type { FloatingFramePipPosition, FloatingFramePipSize } from './floating-frame-pip';
export {
	forgetFloatingFrameBoxes,
	readFloatingFrameBoxes,
	readFloatingFramePipPosition,
	readFloatingFramePipSize,
	writeFloatingFrameBox,
	writeFloatingFramePipPosition,
	writeFloatingFramePipSize,
} from './floating-frame-storage';
export type { FloatingFrameBoxes, FloatingFrameStorage } from './floating-frame-storage';
export { floatingFrameCover } from './floatingFrameCover';
export type {
	FloatingFrameBox,
	FloatingFrameCover,
	FloatingFrameRegions,
} from './floatingFrameCover';
