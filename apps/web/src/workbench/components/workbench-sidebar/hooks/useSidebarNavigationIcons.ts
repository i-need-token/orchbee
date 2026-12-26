import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { useWorkbenchNavigationIconChoices } from '../../../hooks/useWorkbenchNavigationIconChoices';
import type {
	WorkbenchNavigationIconTarget,
	WorkbenchNavigationIcons,
} from '../../../types/workbench-navigation-icons';
import type { SidebarNavigationIcons } from '../types/workbench-sidebar-types';

/**
 * The icons of the list's Projects and Workspaces and the one chooser the sidebar opens for them.
 * Absent where the Session keeps no icons: the rows then lead with the folder and no menu offers
 * the chooser.
 */
export function useSidebarNavigationIcons(
	source: WorkbenchNavigationIcons | undefined,
): SidebarNavigationIcons | undefined {
	const choices = useWorkbenchNavigationIconChoices(source);
	const [choosing, setChoosing] = React.useState<WorkbenchNavigationIconTarget | null>(null);
	const showChooser = useMemoizedFn((target: WorkbenchNavigationIconTarget) => {
		setChoosing(target);
	});
	const closeChooser = useMemoizedFn(() => {
		setChoosing(null);
	});
	const reset = useMemoizedFn((target: WorkbenchNavigationIconTarget) => {
		source?.choose(target, null);
	});
	return React.useMemo(
		() => (choices === null ? undefined : { choices, choosing, closeChooser, reset, showChooser }),
		[choices, choosing, closeChooser, reset, showChooser],
	);
}
