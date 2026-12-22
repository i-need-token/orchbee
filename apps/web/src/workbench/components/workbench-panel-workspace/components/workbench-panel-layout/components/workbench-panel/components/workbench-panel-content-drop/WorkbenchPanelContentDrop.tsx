import type * as React from 'react';

import { WorkbenchDropBox } from '../../../../../../../workbench-drop-box/WorkbenchDropBox';
import type { WorkbenchPanelContentDropPlace } from '../../hooks/useWorkbenchPanelContentDrop';
import styles from './WorkbenchPanelContentDrop.module.css';

interface WorkbenchPanelContentDropProps {
	readonly place: WorkbenchPanelContentDropPlace;
}

/** The half of this Panel a dragged Panel would take, with that Panel as it will stand there. */
export function WorkbenchPanelContentDrop({
	place,
}: WorkbenchPanelContentDropProps): React.ReactNode {
	return (
		<div
			aria-hidden='true'
			className={styles['root']}
			data-slot='workbench-panel-content-drop'
			data-side={place.direction}
		>
			<WorkbenchDropBox ghost={place.ghost} head='title-bar' />
		</div>
	);
}
