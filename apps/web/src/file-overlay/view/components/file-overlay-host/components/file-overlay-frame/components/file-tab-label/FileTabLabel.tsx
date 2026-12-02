import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { FileOverlayGitDecoration } from '../../../../../../file-overlay-contract';
import styles from './FileTabLabel.module.css';

interface FileTabLabelProps {
	/** Whether a row too narrow for the label cuts it short; otherwise the label keeps its width. */
	readonly cutsShort?: boolean;
	/** Its file is gone from disk, which strikes the label through, in the error color unless Git has one. */
	readonly deleted: boolean;
	/** The folders that tell the tab from another showing the same name; empty when none do. */
	readonly description: string;
	/** How Git decorates the file the tab edits; null for none. */
	readonly git: FileOverlayGitDecoration | null;
	readonly name: string;
	/** The next file opened in preview replaces it, which its italics say. */
	readonly preview: boolean;
	/** It shows a version of a file that cannot be edited, which a lock marks. */
	readonly readonly: boolean;
}

/**
 * What tells a file tab by sight after its icon, in its row and on picture-in-picture: its name and
 * its state, as VS Code's tabs show them. Its parts stand in the row that holds it.
 */
export function FileTabLabel({
	cutsShort = false,
	deleted,
	description,
	git,
	name,
	preview,
	readonly,
}: FileTabLabelProps): ReactNode {
	return (
		<span
			className={styles['root']}
			data-cut-short={cutsShort ? '' : undefined}
			data-deleted={deleted ? '' : undefined}
			data-git-color={git?.color ?? undefined}
			data-preview={preview ? '' : undefined}
		>
			<span className={styles['label']}>
				<span className={styles['name']}>{name}</span>
				{description === '' ? null : <span className={styles['description']}>{description}</span>}
			</span>
			{git === null || git.letter === '' ? null : (
				<span className={styles['mark']}>{git.letter}</span>
			)}
			{readonly ? (
				<span className={styles['mark']}>
					<ProductIcon name='lock-small' />
				</span>
			) : null}
		</span>
	);
}
