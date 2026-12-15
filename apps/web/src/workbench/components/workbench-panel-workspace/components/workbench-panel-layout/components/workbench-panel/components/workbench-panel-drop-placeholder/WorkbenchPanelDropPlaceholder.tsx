import * as React from 'react';

import type { PanelSplitDirection } from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelContentDropMessages } from '../../../../../../types/panel-workspace-view';
import { WorkbenchDropHint } from '../../../../../../../workbench-drop-hint/WorkbenchDropHint';
import styles from './WorkbenchPanelDropPlaceholder.module.css';

interface WorkbenchPanelDropPlaceholderProps {
	/** The side of the Panel under the pointer that a release moves the Panel to; null for none. */
	readonly direction: PanelSplitDirection | null;
	readonly messages: WorkbenchPanelContentDropMessages;
}

function hint(messages: WorkbenchPanelContentDropMessages, direction: PanelSplitDirection): string {
	switch (direction) {
		case 'above':
			return messages.splitAbove;
		case 'below':
			return messages.splitBelow;
		case 'left':
			return messages.splitLeft;
		case 'right':
			return messages.splitRight;
	}
}

/**
 * Where a dragged Panel stands in its Tab's layout as the drag shows it. Where a release moves it,
 * the place is in the accent's tint with a line that says so, as a content's drop is.
 */
export function WorkbenchPanelDropPlaceholder({
	direction,
	messages,
}: WorkbenchPanelDropPlaceholderProps): React.ReactNode {
	return (
		<div
			aria-hidden='true'
			className={styles['root']}
			data-moves={direction === null ? undefined : ''}
			data-slot='workbench-panel-drop-placeholder'
		>
			{direction === null ? null : (
				<WorkbenchDropHint>{hint(messages, direction)}</WorkbenchDropHint>
			)}
		</div>
	);
}
