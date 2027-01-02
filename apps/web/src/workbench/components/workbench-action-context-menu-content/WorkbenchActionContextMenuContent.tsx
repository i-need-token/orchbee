import { ContextMenuContent } from '@orchbee/ui/components';
import type * as React from 'react';

import type { WorkbenchActionContextMenuEntry } from '../../types/workbench-action-menu';
import { WorkbenchActionContextMenuItems } from '../workbench-action-context-menu-items/WorkbenchActionContextMenuItems';
import styles from './WorkbenchActionContextMenuContent.module.css';

interface WorkbenchActionContextMenuContentProps {
	readonly entries: readonly WorkbenchActionContextMenuEntry[];
	readonly finalFocus?: React.ComponentProps<typeof ContextMenuContent>['finalFocus'];
}

export function WorkbenchActionContextMenuContent({
	entries,
	finalFocus,
}: WorkbenchActionContextMenuContentProps): React.ReactNode {
	return (
		<ContextMenuContent
			className={styles['menu']}
			finalFocus={finalFocus}
			// The Menu key opens the menu on its press, and asks for the browser's own over it on release.
			onContextMenu={(event) => {
				if (event.button === -1) event.preventDefault();
			}}
		>
			<WorkbenchActionContextMenuItems entries={entries} />
		</ContextMenuContent>
	);
}
