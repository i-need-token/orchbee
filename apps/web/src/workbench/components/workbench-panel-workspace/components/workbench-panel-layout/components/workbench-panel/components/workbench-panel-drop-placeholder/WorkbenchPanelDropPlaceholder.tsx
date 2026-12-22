import type * as React from 'react';

import type { WorkbenchDragGhost } from '../../../../../../../../types/workbench-drag-ghost';
import { WorkbenchDropBox } from '../../../../../../../workbench-drop-box/WorkbenchDropBox';
import styles from './WorkbenchPanelDropPlaceholder.module.css';

interface WorkbenchPanelDropPlaceholderProps {
	/** The dragged Panel, where a release moves it here; null where it moves nothing. */
	readonly ghost: WorkbenchDragGhost | null;
}

/**
 * Where a dragged Panel stands in its Tab's layout as the drag shows it: the Panel as it will stand
 * there where a release moves it, else its empty place.
 */
export function WorkbenchPanelDropPlaceholder({
	ghost,
}: WorkbenchPanelDropPlaceholderProps): React.ReactNode {
	return (
		<div
			aria-hidden='true'
			className={styles['root']}
			data-moves={ghost !== null || undefined}
			data-slot='workbench-panel-drop-placeholder'
		>
			{ghost === null ? null : <WorkbenchDropBox ghost={ghost} head='title-bar' />}
		</div>
	);
}
