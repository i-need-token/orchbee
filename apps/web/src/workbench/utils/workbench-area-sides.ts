import type { ProductIconName } from '@orchbee/ui/components';

import type { WorkbenchAreaSide } from '../model/workbench-area-drag';

/** The sides of a docked Area, in the order every menu lists them. */
export const WORKBENCH_AREA_SIDES: readonly WorkbenchAreaSide[] = [
	'right',
	'below',
	'left',
	'above',
];

/** The arrow of each side in a menu. */
export const WORKBENCH_AREA_SIDE_ICONS: Readonly<Record<WorkbenchAreaSide, ProductIconName>> = {
	above: 'arrow-up',
	below: 'arrow-down',
	left: 'arrow-left',
	right: 'arrow-right',
};
