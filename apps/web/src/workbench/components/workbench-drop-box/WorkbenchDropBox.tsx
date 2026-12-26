import type * as React from 'react';

import type { WorkbenchDragGhost } from '../../types/workbench-drag-ghost';
import styles from './WorkbenchDropBox.module.css';

interface WorkbenchDropBoxProps {
	/** What stands there once it is released; null for what shows no name of its own. */
	readonly ghost: WorkbenchDragGhost | null;
	/** What names it at the top: its Tab in a row of its own, or a Panel's title bar. */
	readonly head: 'tab-row' | 'title-bar';
}

/**
 * What a release would put here, as it will stand: a new Area's Tab over its sheet, or a Panel's
 * title bar over the place of its content, with its icon and name, in the accent's tint. It fills
 * the place that holds it.
 */
export function WorkbenchDropBox({ ghost, head }: WorkbenchDropBoxProps): React.ReactNode {
	return (
		<div
			aria-hidden='true'
			className={styles['root']}
			data-head={head}
			data-slot='workbench-drop-box'
		>
			{ghost === null ? null : (
				<div className={styles['head']}>
					<div className={styles['name']}>
						<span className={styles['icon']}>{ghost.icon}</span>
						<span className={styles['title']}>{ghost.title}</span>
					</div>
				</div>
			)}
			<div className={styles['content']} />
		</div>
	);
}
