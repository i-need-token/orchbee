import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { Codicon } from '../../../../../../../codicon/Codicon';
import { DesktopDialog } from '../../../../../../../desktop-dialog/DesktopDialog';
import { FOLDERS, MERGED, MERGED_BRANCH, WORKTREES } from '../../worktrees-story';
import styles from './WorktreeRemoval.module.css';

/** The product's question before it removes a worktree: what closes and what is deleted, and whether to
 * delete the branch too, which it offers checked for one that is merged. */
export function WorktreeRemoval(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<DesktopDialog
			title={t(workbenchMessages.worktreeRemoveTitle)}
			removes
			cancel={{ label: t(workbenchMessages.resourceCancel), keyName: 'Esc' }}
			confirm={{
				label: t(workbenchMessages.worktreeRemoveConfirm),
				keyName: 'Enter',
				place: 'confirm-removal',
			}}
			cue={WORKTREES.cue('confirms', 'deletes')}
		>
			<span className={styles['description']}>
				{t(workbenchMessages.worktreeRemoveDescription, {
					workspace: MERGED,
					terminals: 1,
					path: `${FOLDERS}${MERGED_BRANCH}`,
					kept: false,
					branch: '',
				})}
			</span>
			<span className={styles['branch']}>
				<span className={styles['choice']}>
					<span className={styles['box']}>
						<Codicon name='check' />
					</span>
					{t(workbenchMessages.worktreeRemoveDeleteBranch, { branch: MERGED_BRANCH })}
				</span>
				<span className={styles['hint']}>
					{t(workbenchMessages.worktreeRemoveBranchState, {
						state: 'merged',
						target: 'main',
						count: 0,
					})}
				</span>
			</span>
		</DesktopDialog>
	);
}
