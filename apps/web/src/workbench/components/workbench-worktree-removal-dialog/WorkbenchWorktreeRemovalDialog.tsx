import { type IntlShape, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	Kbd,
} from '@orchbee/ui/components';
import * as React from 'react';

import { useArmedChoice } from '../../../armed-choice';
import type {
	WorkbenchWorktreeRemovalModel,
	WorkbenchWorktreeRemovalShownPart,
} from '../../hooks/useWorkbenchWorktreeRemoval';
import type {
	WorkbenchWorktreeBranchDeletion,
	WorkbenchWorktreeRemovalBranch,
} from '../../types/workbench-worktrees';
import { nativePath } from '../../utils/nativePath';
import { WorktreeRemovalBranch } from './components/worktree-removal-branch/WorktreeRemovalBranch';
import styles from './WorkbenchWorktreeRemovalDialog.module.css';

interface WorkbenchWorktreeRemovalDialogProps {
	readonly removal: WorkbenchWorktreeRemovalModel;
}

/** Uncommitted files as the warning names them. */
type Discarded = { readonly kind: string; readonly changed: number; readonly untracked: number };

/** What Git refused the last removal for, which it may not have counted here. */
const SOME_CHANGES: Discarded = { kind: 'some', changed: 0, untracked: 0 };

/** The uncommitted files that deleting the worktree would lose; null for none known. */
function discarded({ facts }: WorkbenchWorktreeRemovalShownPart): Discarded | null {
	const uncommitted = facts === 'reading' ? undefined : facts?.uncommitted;
	if (uncommitted?.kind === 'counted' && uncommitted.changed + uncommitted.untracked > 0) {
		const { changed, untracked } = uncommitted;
		let kind = 'both';
		if (changed === 0) kind = 'untracked';
		else if (untracked === 0) kind = 'changed';
		return { kind, changed, untracked };
	}
	return uncommitted?.kind === 'many' ? { kind: 'many', changed: 0, untracked: 0 } : null;
}

/** The branch that may go with the worktree, and the one that stays where none may. */
function branches({ branch, facts }: WorkbenchWorktreeRemovalShownPart): {
	readonly kept: string | null;
	readonly offered: WorkbenchWorktreeRemovalBranch | null;
} {
	if (facts === 'reading') return { kept: null, offered: null };
	if (facts === null) return { kept: branch, offered: null };
	return facts.branch?.deletable === true
		? { kept: null, offered: facts.branch }
		: { kept: facts.branch?.name ?? null, offered: null };
}

/** What goes: the Workspace with its terminals and its files, or the files that one left. */
function removalText(
	intl: IntlShape,
	{ path, terminalCount, workspace }: WorkbenchWorktreeRemovalModel,
	/** The only worktree, by the branch of it that stays; absent for those of several repositories. */
	alone: { readonly kept: string | null } | undefined,
): string {
	const folder = nativePath(path);
	if (alone === undefined) {
		return terminalCount === null
			? intl.formatMessage(workbenchMessages.worktreeDeleteTogether, { path: folder })
			: intl.formatMessage(workbenchMessages.worktreeRemoveTogether, {
					path: folder,
					terminals: terminalCount,
					workspace,
				});
	}
	const branch = { branch: alone.kept ?? '', kept: alone.kept !== null };
	return terminalCount === null
		? intl.formatMessage(workbenchMessages.worktreeDeleteDescription, { ...branch, path: folder })
		: intl.formatMessage(workbenchMessages.worktreeRemoveDescription, {
				...branch,
				path: folder,
				terminals: terminalCount,
				workspace,
			});
}

/**
 * Asks before the worktrees of a Workspace are removed with it, or those deleted that one left, in
 * the destructive tone: what closes and what is deleted, and for each worktree the uncommitted files
 * that would be lost and, where Git allows, whether to delete its branch too, at first only when that
 * is merged. Remove holds the keys, so Enter removes, as in the TUI, only when the question opened
 * knowing nothing uncommitted would be lost; otherwise Cancel holds them. A question asked again after
 * Git refused takes its answer only once it has shown for a second.
 */
export function WorkbenchWorktreeRemovalDialog({
	removal,
}: WorkbenchWorktreeRemovalDialogProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { parts, refused } = removal;
	const asksAgain = refused !== undefined;
	const closed = removal.terminalCount === null;
	const reading = parts.some(({ facts }) => facts === 'reading');
	/** The only worktree of a Workspace whose folder it is. */
	const [alone] = parts.length === 1 && parts[0]?.name === null ? parts : [];
	const known = parts.some((part) => discarded(part) !== null);
	const unnamedChanges = asksAgain && !known;
	const loses = known || asksAgain;
	// The keys never move once the question is open, so a late answer from Git cannot take them.
	const [removeFocused] = React.useState(!reading && !loses);
	const [choices, setChoices] = React.useState<ReadonlyMap<string, boolean>>(new Map());
	const deletion = (
		part: WorkbenchWorktreeRemovalShownPart,
	): WorkbenchWorktreeBranchDeletion | null => {
		const { offered } = branches(part);
		if (offered === null) return null;
		const before = refused === undefined ? offered.merged : refused.deleteBranches.has(part.path);
		return (choices.get(part.path) ?? before) ? { branch: offered.name, tip: offered.tip } : null;
	};
	const [confirmLabel, anywayLabel] = closed
		? [workbenchMessages.worktreeDeleteConfirm, workbenchMessages.worktreeDeleteAnyway]
		: [workbenchMessages.worktreeRemoveConfirm, workbenchMessages.worktreeRemoveAnyway];
	const armed = useArmedChoice('open');
	const removeButton = React.useRef<HTMLButtonElement>(null);
	const cancelButton = React.useRef<HTMLButtonElement>(null);
	const confirm = (): void => {
		if (asksAgain && !armed.now) {
			armed.restart();
			return;
		}
		removal.onConfirm({
			deleteBranches: new Map(
				parts.flatMap((part) => {
					const deleted = deletion(part);
					return deleted === null ? [] : [[part.path, deleted] as const];
				}),
			),
			force: loses,
		});
	};
	const warning = (lost: Discarded): string =>
		intl.formatMessage(workbenchMessages.worktreeRemoveUncommitted, lost);
	const branchBox = (part: WorkbenchWorktreeRemovalShownPart): React.ReactNode => {
		const { offered } = branches(part);
		return offered === null ? null : (
			<WorktreeRemovalBranch
				branch={offered}
				checked={deletion(part) !== null}
				onCheckedChange={(next) => setChoices(new Map([...choices, [part.path, next]]))}
			/>
		);
	};
	const lostAlone = alone === undefined ? null : discarded(alone);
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
					if (asksAgain && event.key !== 'Enter' && event.key !== 'Escape') armed.restart();
				}}
			>
				<AlertDialogHeader className={styles['header']}>
					<AlertDialogTitle className={styles['title']}>
						{closed
							? intl.formatMessage(workbenchMessages.worktreeDeleteTitle, {
									workspace: removal.workspace,
								})
							: intl.formatMessage(workbenchMessages.worktreeRemoveTitle, { count: parts.length })}
					</AlertDialogTitle>
					<AlertDialogDescription className={styles['description']}>
						<span className={styles['line']}>
							{removalText(intl, removal, alone === undefined ? undefined : branches(alone))}
						</span>
						{unnamedChanges || lostAlone !== null ? (
							<span className={styles['line']} data-tone='warning'>
								{warning(lostAlone ?? SOME_CHANGES)}
							</span>
						) : null}
					</AlertDialogDescription>
				</AlertDialogHeader>
				{alone === undefined ? (
					<ul className={styles['parts']}>
						{parts.map((part) => {
							const lost = discarded(part);
							const { kept } = branches(part);
							return (
								<li className={styles['part']} key={part.path}>
									<span className={styles['name']}>{part.name}</span>
									{lost === null ? null : (
										<span className={styles['line']} data-tone='warning'>
											{warning(lost)}
										</span>
									)}
									{branchBox(part)}
									{kept === null ? null : (
										<span className={styles['line']}>
											{intl.formatMessage(workbenchMessages.worktreeRemoveBranchKept, {
												branch: kept,
											})}
										</span>
									)}
								</li>
							);
						})}
					</ul>
				) : (
					branchBox(alone)
				)}
				{reading ? (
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
						{intl.formatMessage(asksAgain ? anywayLabel : confirmLabel)}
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
