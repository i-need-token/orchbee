import type * as React from 'react';

import type { WorkbenchPanelContentDropMessages } from '../../../../../../types/panel-workspace-view';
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
		case 'join':
			return messages.join;
		case 'tabs':
			return zone.reorder ? messages.reorder : messages.join;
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
 * The place a dragged content would take in this Panel, in the accent's tint as VS Code shows an
 * editor's drop, with a line that says what a release does: the whole Panel to join it, the half
 * on a side for a new Panel there, or the title bar, whose tabs mark the boundary, to join among
 * its tabs.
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
			<span className={styles['hint']}>{hint(messages, zone)}</span>
		</div>
	);
}
