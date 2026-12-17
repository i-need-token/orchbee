import {
	floatingFramePipBox,
	type FloatingFrameBox,
	type FloatingFramePipPosition,
	type FloatingFramePipSize,
} from '../model';
import {
	useFloatingFrameRegions,
	type FloatingFrameRegionElements,
} from './useFloatingFrameRegions';

/** What decides where picture-in-picture stands. */
export interface FloatingFramePipPlace {
	readonly fileBarPosition: 'left' | 'right';
	readonly pipPosition: FloatingFramePipPosition | null;
	readonly pipSize: FloatingFramePipSize | null;
	readonly regions: FloatingFrameRegionElements;
	readonly sidebarDocked: boolean;
}

/**
 * The box picture-in-picture stands at, or would, in the Workbench root's coordinates, for what shows
 * there beside the frame. It follows the terminal area while `active`; null until it is measured.
 */
export function useFloatingFramePipBox(
	{ fileBarPosition, pipPosition, pipSize, regions, sidebarDocked }: FloatingFramePipPlace,
	active: boolean,
): FloatingFrameBox | null {
	const measured = useFloatingFrameRegions(regions, sidebarDocked, fileBarPosition, active);
	return measured === null ? null : floatingFramePipBox(measured, pipPosition, pipSize);
}
