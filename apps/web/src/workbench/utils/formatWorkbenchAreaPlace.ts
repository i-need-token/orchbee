import { type IntlShape, workbenchMessages } from '@orchbee/i18n';

import type { WorkbenchAreaPlace } from '../model/workbench-docked-layout';

/** Where a docked Area sits, as a Move to list says it after the Area's name. */
export function formatWorkbenchAreaPlace(
	intl: IntlShape,
	{ cell, order }: WorkbenchAreaPlace,
): string {
	return order === null
		? intl.formatMessage(workbenchMessages.areaPlace, { cell })
		: intl.formatMessage(workbenchMessages.areaPlaceOrdered, { cell, order });
}
