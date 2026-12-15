import type { ReactNode } from 'react';

import { CONVERSATION_LIMITS } from '../../../../../../conversation-display-policy';
import type { StepRow } from '../../../../../../conversation-rows';
import styles from './ChangeBlock.module.css';
import { FileChange } from './components/file-change/FileChange';

interface ChangeBlockProps {
	readonly row: StepRow;
}

/** The files one step changed, each with its change; past a few, each file's title line first. */
export function ChangeBlock({ row }: ChangeBlockProps): ReactNode {
	const folds = row.step.changes.length > CONVERSATION_LIMITS.stepFilesOpen;
	return (
		<div className={styles['root']}>
			{row.step.changes.map((change, index) => (
				// A step's changes keep their order, and each one's parts are kept by its place.
				<FileChange key={index} change={change} folds={folds} index={index} row={row} />
			))}
		</div>
	);
}
