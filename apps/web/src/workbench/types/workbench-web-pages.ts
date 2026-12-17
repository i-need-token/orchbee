import type { ActionInvocationSource } from '@orchbee/actions';

import type { WorkbenchActionMenuCommand } from './workbench-action-menu';

/**
 * A page's own rows of a menu, by its content: Open in System Browser and Copy URL, where they
 * apply; none for a blank page. Each row runs its action from `source`.
 */
export type WorkbenchWebPageMenu = (
	contentId: string,
	source: ActionInvocationSource,
) => readonly WorkbenchActionMenuCommand[];
