import { ContextMenuContent } from '@orchbee/ui/components';
import type * as React from 'react';

import type {
	WorkbenchActionMenuChoice,
	WorkbenchActionMenuEntry,
} from '../../types/workbench-action-menu';
import { WorkbenchActionContextMenuItems } from '../workbench-action-context-menu-items/WorkbenchActionContextMenuItems';

interface WorkbenchActionContextMenuContentProps {
	/** A choice shows only here: no ellipsis menu holds one. */
	readonly entries: readonly (WorkbenchActionMenuChoice | WorkbenchActionMenuEntry)[];
	readonly finalFocus?: React.ComponentProps<typeof ContextMenuContent>['finalFocus'];
}

export function WorkbenchActionContextMenuContent({
	entries,
	finalFocus,
}: WorkbenchActionContextMenuContentProps): React.ReactNode {
	return (
		<ContextMenuContent finalFocus={finalFocus}>
			<WorkbenchActionContextMenuItems entries={entries} />
		</ContextMenuContent>
	);
}
