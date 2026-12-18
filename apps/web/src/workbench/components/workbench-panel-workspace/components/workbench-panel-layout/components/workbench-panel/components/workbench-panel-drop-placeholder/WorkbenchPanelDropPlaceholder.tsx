import type * as React from 'react';

import styles from './WorkbenchPanelDropPlaceholder.module.css';

interface WorkbenchPanelDropPlaceholderProps {
	/** Whether a release moves the Panel here. */
	readonly moves: boolean;
}

/**
 * Where a dragged Panel stands in its Tab's layout as the drag shows it, in the accent's tint where a
 * release moves it, as a content's drop is.
 */
export function WorkbenchPanelDropPlaceholder({
	moves,
}: WorkbenchPanelDropPlaceholderProps): React.ReactNode {
	return (
		<div
			aria-hidden='true'
			className={styles['root']}
			data-moves={moves || undefined}
			data-slot='workbench-panel-drop-placeholder'
		/>
	);
}
