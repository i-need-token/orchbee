import type * as React from 'react';

import type { WorkbenchDragGhost } from '../../types/workbench-drag-ghost';
import styles from './WorkbenchDropBox.module.css';

interface WorkbenchDropBoxProps {
	/**
	 * What stands there once it is released; null for what shows no name of its own, as the File Bar,
	 * whose row holds no Tab.
	 */
	readonly ghost: WorkbenchDragGhost | null;
	/** What stands at its top: an Area's row, with its Tab, or a Panel's title bar. */
	readonly head: 'tab-row' | 'title-bar';
}

/**
 * What a release would put here, as it will stand: a new Area's Tab in its row over its sheet, the
 * File Bar's row over its sheet, or a Panel's title bar over the place of its content, with its icon
 * and name, in the accent's tint. It fills the place that holds it.
 */
export function WorkbenchDropBox({ ghost, head }: WorkbenchDropBoxProps): React.ReactNode {
	// An Area's row stands over its sheet whether or not it holds a Tab to name.
	const showsHead = ghost !== null || head === 'tab-row';
	return (
		<div
			aria-hidden='true'
			className={styles['root']}
			data-head={head}
			data-slot='workbench-drop-box'
		>
			{showsHead ? (
				<div className={styles['head']}>
					{ghost === null ? null : (
						<div className={styles['name']}>
							<span className={styles['icon']}>{ghost.icon}</span>
							<span className={styles['title']}>{ghost.title}</span>
						</div>
					)}
				</div>
			) : null}
			<div className={styles['content']} />
		</div>
	);
}
