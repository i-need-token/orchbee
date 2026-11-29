import { sessionSwitcherMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from '@orchbee/ui/components';
import { useRef, type ReactNode } from 'react';

import type { WorkbenchSessionSwitcherRow } from '../../../../hooks/useWorkbenchSessionSwitcher';
import styles from './SessionConfirmDialog.module.css';

interface SessionConfirmDialogProps {
	readonly finalFocus: () => HTMLElement | null;
	readonly kind: 'delete' | 'stop';
	readonly onCancel: () => void;
	readonly onConfirm: () => void;
	readonly row: WorkbenchSessionSwitcherRow;
}

/**
 * Stop Session or Delete Session: the Session by its label, what the change ends, then what it
 * keeps. Cancel holds the focus, since neither change can be undone.
 */
export function SessionConfirmDialog({
	finalFocus,
	kind,
	onCancel,
	onConfirm,
	row,
}: SessionConfirmDialogProps): ReactNode {
	const intl = useOrchbeeIntl();
	const cancel = useRef<HTMLButtonElement>(null);
	let consequence: string | null;
	let kept: string | null;
	if (kind === 'delete') {
		consequence = intl.formatMessage(sessionSwitcherMessages.deleteWhat);
		kept = intl.formatMessage(sessionSwitcherMessages.deleteKept);
	} else {
		// A Session whose terminals were not read says only what it keeps.
		consequence =
			row.terminals === null
				? null
				: intl.formatMessage(sessionSwitcherMessages.stopTerminals, { terminals: row.terminals });
		kept = row.terminals === 0 ? null : intl.formatMessage(sessionSwitcherMessages.stopKept);
	}
	return (
		<AlertDialog
			onOpenChange={(open) => {
				if (!open) onCancel();
			}}
			open
		>
			<AlertDialogContent
				className={styles['content']}
				data-slot='session-confirm-dialog'
				finalFocus={finalFocus}
				initialFocus={cancel}
			>
				<AlertDialogHeader className={styles['header']}>
					<AlertDialogTitle className={styles['title']}>
						{intl.formatMessage(
							kind === 'delete'
								? sessionSwitcherMessages.deleteTitle
								: sessionSwitcherMessages.stopTitle,
						)}
					</AlertDialogTitle>
					<AlertDialogDescription className={styles['description']}>
						<span className={styles['target']}>{row.label}</span>
						{consequence === null ? null : (
							<span className={styles['consequence']}>{consequence}</span>
						)}
						{kept === null ? null : <span className={styles['line']}>{kept}</span>}
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter className={styles['footer']}>
					<AlertDialogCancel ref={cancel}>
						{intl.formatMessage(sessionSwitcherMessages.cancel)}
					</AlertDialogCancel>
					<AlertDialogAction variant='destructive' onClick={onConfirm}>
						{intl.formatMessage(
							kind === 'delete'
								? sessionSwitcherMessages.deleteSubmit
								: sessionSwitcherMessages.stopSubmit,
						)}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
