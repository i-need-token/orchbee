import type * as React from 'react';

import type { WorkbenchPanelContentDropMessages } from '../../../../../../types/panel-workspace-view';
import { WorkbenchDropHint } from '../../../../../../../workbench-drop-hint/WorkbenchDropHint';
import type { WorkbenchPanelContentDropZone } from '../../hooks/useWorkbenchPanelContentDrop';
import styles from './WorkbenchPanelContentDrop.module.css';

interface WorkbenchPanelContentDropProps {
	readonly messages: WorkbenchPanelContentDropMessages;
	/** The Panel's name, which the line names where the drop joins it. */
	readonly name: string;
	readonly zone: WorkbenchPanelContentDropZone;
}

function hint(
	messages: WorkbenchPanelContentDropMessages,
	name: string,
	zone: WorkbenchPanelContentDropZone,
): string {
	switch (zone.kind) {
		case 'join':
			return messages.join(name);
		case 'tabs':
			return zone.reorder ? messages.reorder : messages.join(name);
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
 * The place a dragged content or whole Panel would take in this Panel, in the accent's tint as VS
 * Code shows an editor's drop, with a line that says what a release does: the whole Panel to join
 * it, which the line names, the half on a side for a new Panel there, or the title bar, whose tabs
 * mark the boundary, to join among its tabs.
 */
export function WorkbenchPanelContentDrop({
	messages,
	name,
	zone,
}: WorkbenchPanelContentDropProps): React.ReactNode {
	return (
		<div
			aria-hidden='true'
			className={styles['root']}
			data-slot='workbench-panel-content-drop'
			data-zone={zone.kind === 'split' ? zone.direction : zone.kind}
		>
			<WorkbenchDropHint>{hint(messages, name, zone)}</WorkbenchDropHint>
		</div>
	);
}
