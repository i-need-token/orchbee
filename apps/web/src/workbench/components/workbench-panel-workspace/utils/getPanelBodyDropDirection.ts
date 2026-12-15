import type { PanelSplitDirection } from '../model/panel-workspace-state';
import { getPanelDropDirection } from './getPanelDropDirection';

/**
 * The side of a Panel's body, below its title bar, whose quarter at an edge `point` lies in, as an
 * editor group's edges take a drop in VS Code; null over the title bar and the body's middle, which
 * join the Panel instead.
 */
export function getPanelBodyDropDirection(
	element: HTMLElement,
	point: { readonly x: number; readonly y: number },
): PanelSplitDirection | null {
	const bounds = element.getBoundingClientRect();
	const header = element.querySelector<HTMLElement>('[data-slot="workbench-panel-header"]');
	const top = header?.getBoundingClientRect().bottom ?? bounds.top;
	if (point.y < top) return null;
	return getPanelDropDirection(
		{
			bottom: bounds.bottom,
			height: bounds.bottom - top,
			left: bounds.left,
			right: bounds.right,
			top,
			width: bounds.width,
		},
		point,
		'quarters',
	);
}
