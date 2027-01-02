import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Checkbox } from '@orchbee/ui/components';
import { useId, type ReactNode } from 'react';

import type { WorkbenchWorktreeRemovalBranch } from '../../../../types/workbench-worktrees';
import styles from './WorktreeRemovalBranch.module.css';

interface WorktreeRemovalBranchProps {
	readonly branch: WorkbenchWorktreeRemovalBranch;
	readonly checked: boolean;
	readonly onCheckedChange: (checked: boolean) => void;
}

/** Which of the hint's sentences describes what deleting the branch would lose. */
function branchState(branch: WorkbenchWorktreeRemovalBranch): string {
	if (branch.merged) return 'merged';
	const untargeted = branch.target === null ? 'Untargeted' : '';
	if (branch.uniqueCommits === null) return `unknown${untargeted}`;
	return `${branch.uniqueCommits === 0 ? 'held' : 'unique'}${untargeted}`;
}

/** The box that deletes a worktree's branch with it, and what that would lose. */
export function WorktreeRemovalBranch({
	branch,
	checked,
	onCheckedChange,
}: WorktreeRemovalBranchProps): ReactNode {
	const intl = useOrchbeeIntl();
	const hint = useId();
	return (
		<div className={styles['branch']}>
			<label className={styles['checkbox']}>
				<Checkbox aria-describedby={hint} checked={checked} onCheckedChange={onCheckedChange} />
				{intl.formatMessage(workbenchMessages.worktreeRemoveDeleteBranch, { branch: branch.name })}
			</label>
			<span className={styles['hint']} data-tone={branch.merged ? undefined : 'warning'} id={hint}>
				{intl.formatMessage(workbenchMessages.worktreeRemoveBranchState, {
					count: branch.uniqueCommits ?? 0,
					state: branchState(branch),
					target: branch.target ?? '',
				})}
			</span>
		</div>
	);
}
