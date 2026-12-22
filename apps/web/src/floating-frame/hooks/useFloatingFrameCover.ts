import {
	floatingFrameCover,
	floatingFrameRoom,
	type FloatingFrameBox,
	type FloatingFrameCover,
	type FloatingFramePipPosition,
	type FloatingFramePipSize,
} from '../model';
import type { FloatingFrameRegionElements } from '../utils';
import { useFloatingFrameRegions } from './useFloatingFrameRegions';

/** What decides where picture-in-picture stands. */
export interface FloatingFramePipPlace {
	readonly pipPosition: FloatingFramePipPosition | null;
	readonly pipSize: FloatingFramePipSize | null;
	readonly regions: FloatingFrameRegionElements;
}

/**
 * The room a floating frame opens in and what its scrim dims, in the Workbench root's coordinates,
 * for what shows there by itself. It follows the terminal area while `active`; null until it is
 * measured.
 */
export function useFloatingFrameCover(
	{ regions }: Pick<FloatingFramePipPlace, 'regions'>,
	active: boolean,
): { readonly cover: FloatingFrameCover; readonly room: FloatingFrameBox } | null {
	const measured = useFloatingFrameRegions(regions, active);
	return measured === null
		? null
		: { cover: floatingFrameCover(measured, 'default'), room: floatingFrameRoom(measured) };
}
