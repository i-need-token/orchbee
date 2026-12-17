import { floatingFrameCover, type FloatingFrameBox } from '../model';
import type { FloatingFramePipPlace } from './useFloatingFramePipBox';
import { useFloatingFrameRegions } from './useFloatingFrameRegions';

/**
 * The box a floating frame covers as it first opens, in the Workbench root's coordinates, for what
 * shows there by itself. It follows the terminal area while `active`; null until it is measured.
 */
export function useFloatingFrameCoverBox(
	{
		fileBarPosition,
		regions,
		sidebarDocked,
	}: Pick<FloatingFramePipPlace, 'fileBarPosition' | 'regions' | 'sidebarDocked'>,
	active: boolean,
): FloatingFrameBox | null {
	const measured = useFloatingFrameRegions(regions, sidebarDocked, fileBarPosition, active);
	return measured === null ? null : floatingFrameCover(measured, 'default');
}
