import type * as React from 'react';

import type { WorkbenchPanelContentDropMessages } from '../../../../../../types/panel-workspace-view';
import { WorkbenchDropHint } from '../../../../../../../workbench-drop-hint/WorkbenchDropHint';
import type { WorkbenchPanelContentDropZone } from '../../hooks/useWorkbenchPanelContentDrop';
import styles from './WorkbenchPanelContentDrop.module.css';

interface WorkbenchPanelContentDropProps {
	readonly messages: WorkbenchPanelContentDropMessages;
	readonly zone: WorkbenchPanelContentDropZone;
}

function hint(
	messages: WorkbenchPanelContentDropMessages,
	zone: WorkbenchPanelContentDropZone,
): string {
	switch (zone.kind) {
		case 'new-tab':
			return messages.newTab;
		case 'split':
			switch (zone.direction) {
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
}

/**
 * The place a dragged whole Panel would take in this Panel, in the accent's tint as VS Code shows an
 * editor's drop, with a line that says what a release does: the whole Panel for a new Tab after the
 * one shown here, or the half on a side for the Panel to stand there.
 */
export function WorkbenchPanelContentDrop({
	messages,
	zone,
}: WorkbenchPanelContentDropProps): React.ReactNode {
	return (
		<div
			aria-hidden='true'
			className={styles['root']}
			data-slot='workbench-panel-content-drop'
			data-zone={zone.kind === 'split' ? zone.direction : zone.kind}
		>
			<WorkbenchDropHint>{hint(messages, zone)}</WorkbenchDropHint>
		</div>
	);
}
