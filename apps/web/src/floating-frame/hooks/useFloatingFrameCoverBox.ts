import {
	floatingFrameCover,
	type FloatingFrameBox,
	type FloatingFramePipPosition,
	type FloatingFramePipSize,
} from '../model';
import type { FloatingFrameRegionElements } from '../utils';
import { useFloatingFrameRegions } from './useFloatingFrameRegions';

/** What decides where picture-in-picture stands. */
export interface FloatingFramePipPlace {
	readonly fileBarPosition: 'left' | 'right';
	readonly pipPosition: FloatingFramePipPosition | null;
	readonly pipSize: FloatingFramePipSize | null;
	readonly regions: FloatingFrameRegionElements;
}

/**
 * The box a floating frame covers as it first opens, in the Workbench root's coordinates, for what
 * shows there by itself. It follows the terminal area while `active`; null until it is measured.
 */
export function useFloatingFrameCoverBox(
	{ fileBarPosition, regions }: Pick<FloatingFramePipPlace, 'fileBarPosition' | 'regions'>,
	active: boolean,
): FloatingFrameBox | null {
	const measured = useFloatingFrameRegions(regions, fileBarPosition, active);
	return measured === null ? null : floatingFrameCover(measured, 'default');
}
