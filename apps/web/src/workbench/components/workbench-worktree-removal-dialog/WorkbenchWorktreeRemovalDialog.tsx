import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	Checkbox,
	Kbd,
} from '@orchbee/ui/components';
import * as React from 'react';

import { useArmedChoice } from '../../../armed-choice';
import type { WorkbenchWorktreeRemovalModel } from '../../hooks/useWorkbenchWorktreeRemoval';
import type {
	WorkbenchWorktreeRemovalBranch,
	WorkbenchWorktreeRemovalFacts,
} from '../../types/workbench-worktrees';
import styles from './WorkbenchWorktreeRemovalDialog.module.css';

interface WorkbenchWorktreeRemovalDialogProps {
	readonly removal: WorkbenchWorktreeRemovalModel;
}

/** The uncommitted files the removal would delete, as the warning names them; null for none known. */
function discarded(
	facts: WorkbenchWorktreeRemovalFacts | null,
	refusedForChanges: boolean,
): { readonly kind: string; readonly changed: number; readonly untracked: number } | null {
	const uncommitted = facts?.uncommitted;
	if (uncommitted?.kind === 'counted' && uncommitted.changed + uncommitted.untracked > 0) {
		const { changed, untracked } = uncommitted;
		let kind = 'both';
		if (changed === 0) kind = 'untracked';
		else if (untracked === 0) kind = 'changed';
		return { kind, changed, untracked };
	}
	if (uncommitted?.kind === 'many') return { kind: 'many', changed: 0, untracked: 0 };
	// Git refused the last removal for changes it may not have counted here.
	return refusedForChanges ? { kind: 'some', changed: 0, untracked: 0 } : null;
}

/** Which of the hint's sentences describes what deleting the branch would lose. */
function branchState(branch: WorkbenchWorktreeRemovalBranch): string {
	if (branch.merged) return 'merged';
	const untargeted = branch.target === null ? '-untargeted' : '';
	if (branch.uniqueCommits === null) return `unknown${untargeted}`;
	return `${branch.uniqueCommits === 0 ? 'held' : 'unique'}${untargeted}`;
}

/**
 * Asks before a Worktree is removed, in the destructive tone: what closes and what is deleted, the
 * uncommitted files that would be lost, and, where Git allows, whether to delete the branch too, at
 * first only when it is merged. Remove holds the keys, so Enter removes, as in the TUI, only when
 * the question opened knowing nothing uncommitted would be lost; otherwise Cancel holds them. A
 * question asked again after Git refused takes its answer only once it has shown for a second.
 */
export function WorkbenchWorktreeRemovalDialog({
	removal,
}: WorkbenchWorktreeRemovalDialogProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { facts, refusedForChanges } = removal;
	const known = facts === 'reading' ? null : facts;
	const lost = discarded(known, refusedForChanges);
	// The keys never move once the question is open, so a late answer from Git cannot take them.
	const [removeFocused] = React.useState(facts !== 'reading' && lost === null);
	const branch = known?.branch ?? null;
	const offered = branch?.deletable === true ? branch : null;
	const [choice, setChoice] = React.useState<boolean | null>(null);
	const deleteBranch = offered !== null && (choice ?? removal.deleteBranch ?? offered.merged);
	let kept: string | null = null;
	if (facts === null) kept = removal.branch;
	else if (facts !== 'reading' && offered === null) kept = branch?.name ?? null;
	const armed = useArmedChoice('open');
	const removeButton = React.useRef<HTMLButtonElement>(null);
	const cancelButton = React.useRef<HTMLButtonElement>(null);
	const hint = React.useId();
	const confirm = (): void => {
		if (refusedForChanges && !armed.now) {
			armed.restart();
			return;
		}
		removal.onConfirm({
			deleteBranch:
				deleteBranch && offered !== null ? { branch: offered.name, tip: offered.tip } : null,
			force: lost !== null,
		});
	};
	return (
		<AlertDialog
			open
			onOpenChange={(open) => {
				if (!open) removal.onCancel();
			}}
		>
			<AlertDialogContent
				className={styles['content']}
				finalFocus={removal.finalFocus}
				initialFocus={removeFocused ? removeButton : cancelButton}
				onKeyDownCapture={(event) => {
					// Every key but Enter and Escape starts the second again.
					if (refusedForChanges && event.key !== 'Enter' && event.key !== 'Escape') {
						armed.restart();
					}
				}}
			>
				<AlertDialogHeader className={styles['header']}>
					<AlertDialogTitle className={styles['title']}>
						{intl.formatMessage(workbenchMessages.worktreeRemoveTitle)}
					</AlertDialogTitle>
					<AlertDialogDescription className={styles['description']}>
						<span className={styles['line']}>
							{intl.formatMessage(workbenchMessages.worktreeRemoveDescription, {
								branch: kept ?? '',
								kept: kept !== null,
								path: removal.path,
								terminals: removal.terminalCount,
								workspace: removal.workspace,
							})}
						</span>
						{lost === null ? null : (
							<span className={styles['line']} data-tone='warning'>
								{intl.formatMessage(workbenchMessages.worktreeRemoveUncommitted, lost)}
							</span>
						)}
					</AlertDialogDescription>
				</AlertDialogHeader>
				{offered === null ? null : (
					<div className={styles['branch']}>
						<label className={styles['checkbox']}>
							<Checkbox
								aria-describedby={hint}
								checked={deleteBranch}
								onCheckedChange={(next) => setChoice(next)}
							/>
							{intl.formatMessage(workbenchMessages.worktreeRemoveDeleteBranch, {
								branch: offered.name,
							})}
						</label>
						<span
							className={styles['hint']}
							data-tone={offered.merged ? undefined : 'warning'}
							id={hint}
						>
							{intl.formatMessage(workbenchMessages.worktreeRemoveBranchState, {
								count: offered.uniqueCommits ?? 0,
								state: branchState(offered),
								target: offered.target ?? '',
							})}
						</span>
					</div>
				)}
				{facts === 'reading' ? (
					<p aria-live='polite' className={styles['reading']}>
						{intl.formatMessage(workbenchMessages.worktreeRemoveReading)}
					</p>
				) : null}
				<AlertDialogFooter className={styles['footer']}>
					<AlertDialogCancel ref={cancelButton}>
						{intl.formatMessage(workbenchMessages.panelCancel)}
						<Kbd aria-hidden='true' className={styles['shortcut']}>
							Esc
						</Kbd>
					</AlertDialogCancel>
					<AlertDialogAction ref={removeButton} variant='destructive' onClick={confirm}>
						{intl.formatMessage(
							refusedForChanges
								? workbenchMessages.worktreeRemoveAnyway
								: workbenchMessages.worktreeRemoveConfirm,
						)}
						{removeFocused ? (
							<Kbd aria-hidden='true' className={styles['shortcut']}>
								Enter
							</Kbd>
						) : null}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
