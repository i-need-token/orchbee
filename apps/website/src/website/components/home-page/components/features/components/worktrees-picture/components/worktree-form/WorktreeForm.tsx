import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { ProductIcon } from '../../../../../../../product-icon/ProductIcon';
import styles from './WorktreeForm.module.css';

/** The product's form for a new worktree with the `branch` a person has typed, and where its checkout
 * goes, a folder of its own in `folders`. It is as wide as its holder, and its words follow the page
 * language. */
export function WorktreeForm({
	branch,
	folders,
}: {
	branch: string;
	folders: string;
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<div className={styles['dialog']}>
			<span className={styles['title']}>{t(workbenchMessages.worktreeFormTitle)}</span>
			<div className={styles['field']}>
				{t(workbenchMessages.worktreeFormBranch)}
				<span className={styles['input']}>
					{branch}
					<span className={styles['caret']} />
				</span>
				<span className={styles['help']}>{t(workbenchMessages.worktreeFormBranchHelp)}</span>
			</div>
			<div>
				<span className={styles['options']}>
					<ProductIcon name='chevron-right' size='disclosure' />
					{t(workbenchMessages.worktreeFormOptions)}
				</span>
				<span className={styles['location']}>
					{t(workbenchMessages.worktreeFormSummary, {
						base: 'HEAD',
						location: folders + branch,
					})}
				</span>
			</div>
			<div className={styles['buttons']}>
				<span className={styles['button']}>
					{t(workbenchMessages.resourceCancel)}
					<span className={styles['key']}>Esc</span>
				</span>
				<span className={styles['button']} data-primary=''>
					{t(workbenchMessages.resourceCreate)}
					<span className={styles['key']}>Enter</span>
				</span>
			</div>
			<span className={styles['close']}>
				<ProductIcon name='close' />
			</span>
		</div>
	);
}
