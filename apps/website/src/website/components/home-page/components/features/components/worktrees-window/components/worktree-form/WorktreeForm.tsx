import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { Codicon } from '../../../../../../../codicon/Codicon';
import { DesktopDialog } from '../../../../../../../desktop-dialog/DesktopDialog';
import { cueOf, typedOf } from '../../../../../../../figure/figure-attributes';
import { BRANCH, FOLDERS, WORKTREES } from '../../worktrees-story';
import styles from './WorktreeForm.module.css';

const { cue, typing } = WORKTREES;

/** The product's form for a new worktree: the person types the branch, and the line under it says where
 * the checkout goes. */
export function WorktreeForm(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	const typed = typing('types', 'typed');
	return (
		<DesktopDialog
			title={t(workbenchMessages.worktreeFormTitle)}
			cancel={{ label: t(workbenchMessages.resourceCancel), keyName: 'Esc' }}
			confirm={{
				label: t(workbenchMessages.resourceCreate),
				keyName: 'Enter',
				place: 'create-worktree',
			}}
			cue={cue('asks', 'creates')}
		>
			<span className={styles['field']}>
				<span className={styles['label']}>{t(workbenchMessages.worktreeFormBranch)}</span>
				<span className={styles['input']}>
					<span data-typed={typedOf(typed)}>{BRANCH}</span>
					<span className={styles['caret']} />
				</span>
				<span className={styles['help']}>{t(workbenchMessages.worktreeFormBranchHelp)}</span>
			</span>
			<span className={styles['options']}>
				<span className={styles['summary']}>
					<Codicon name='chevron-right' size='disclosure' />
					{t(workbenchMessages.worktreeFormOptions)}
				</span>
				<span className={styles['location']}>
					{t(workbenchMessages.worktreeFormSummary, { base: 'HEAD', location: FOLDERS })}
					<span data-typed={typedOf(typed)}>{BRANCH}</span>
					<span data-cut='' data-cue={cueOf(cue('start', 'types'))}>
						{'{branch}'}
					</span>
				</span>
			</span>
		</DesktopDialog>
	);
}
