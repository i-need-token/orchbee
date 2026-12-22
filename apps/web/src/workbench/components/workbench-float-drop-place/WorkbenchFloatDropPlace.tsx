import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type * as React from 'react';

import type { WorkbenchFloatDrop } from '../../model/WorkbenchFloatDrop';
import type { WorkbenchDragGhost } from '../../types/workbench-drag-ghost';
import { WorkbenchDropBox } from '../workbench-drop-box/WorkbenchDropBox';
import { WorkbenchFloatDropZone } from '../workbench-float-drop-zone/WorkbenchFloatDropZone';
import styles from './WorkbenchFloatDropPlace.module.css';

interface WorkbenchFloatDropPlaceProps {
	readonly float: WorkbenchFloatDrop;
	/** What a release now would show here; null while it would not land here. */
	readonly ghost: WorkbenchDragGhost | null;
}

/**
 * Where a drag finds the floating window while the Workspace has none: a small empty window that says
 * what it is, and what stands there once released while a release would put it there.
 */
export function WorkbenchFloatDropPlace({
	float,
	ghost,
}: WorkbenchFloatDropPlaceProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div aria-hidden='true' className={styles['root']} data-slot='workbench-float-place'>
			{ghost === null ? (
				<div className={styles['offer']}>
					<ProductIcon name='open-in-window' />
					{intl.formatMessage(workbenchMessages.floatingWindowLabel)}
				</div>
			) : (
				<WorkbenchDropBox ghost={ghost} head='title-bar' />
			)}
			<WorkbenchFloatDropZone float={float} />
		</div>
	);
}
