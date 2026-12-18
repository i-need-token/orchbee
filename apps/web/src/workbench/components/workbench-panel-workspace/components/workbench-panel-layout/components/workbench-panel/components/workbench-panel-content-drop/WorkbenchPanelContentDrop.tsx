import type * as React from 'react';

import type { WorkbenchPanelContentDropZone } from '../../hooks/useWorkbenchPanelContentDrop';
import styles from './WorkbenchPanelContentDrop.module.css';

interface WorkbenchPanelContentDropProps {
	readonly zone: WorkbenchPanelContentDropZone;
}

/**
 * The place a dragged whole Panel would take in this Panel, in the accent's tint as VS Code shows an
 * editor's drop: the whole Panel for a new Tab after the one shown here, or the half on a side for
 * the Panel to stand there.
 */
export function WorkbenchPanelContentDrop({
	zone,
}: WorkbenchPanelContentDropProps): React.ReactNode {
	return (
		<div
			aria-hidden='true'
			className={styles['root']}
			data-slot='workbench-panel-content-drop'
			data-zone={zone.kind === 'split' ? zone.direction : zone.kind}
		/>
	);
}
