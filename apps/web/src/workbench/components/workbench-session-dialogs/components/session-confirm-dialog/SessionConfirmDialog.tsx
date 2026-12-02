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
 * A stop's count on each place that runs the Session's `terminals` once a remote machine does,
 * this computer first, and why those on a machine its node does not serve keep running.
 */
function machineLines(
	intl: ReturnType<typeof useOrchbeeIntl>,
	row: WorkbenchSessionSwitcherRow,
	terminals: number,
): readonly string[] {
	if (row.machines.length === 0) return [];
	const away = row.machines.reduce((sum, machine) => sum + machine.terminals, 0);
	const lines: string[] = [];
	if (terminals > away) {
		lines.push(
			intl.formatMessage(sessionSwitcherMessages.stopHere, { terminals: terminals - away }),
		);
	}
	for (const machine of row.machines) {
		lines.push(
			intl.formatMessage(
				machine.reachable
					? sessionSwitcherMessages.machine
					: sessionSwitcherMessages.machineUnreachable,
				{ machine: machine.machine, terminals: machine.terminals },
			),
		);
	}
	if (row.machines.some((machine) => !machine.reachable)) {
		lines.push(intl.formatMessage(sessionSwitcherMessages.stopUnreachable));
	}
	return lines;
}

/**
 * What a deletion leaves running on other machines: the stopped Session's terminals each still
 * runs, which nothing ends once the Session is gone.
 */
function keptMachineLines(
	intl: ReturnType<typeof useOrchbeeIntl>,
	row: WorkbenchSessionSwitcherRow,
): readonly string[] {
	if (row.machines.length === 0) return [];
	return [
		intl.formatMessage(sessionSwitcherMessages.deleteMachines),
		...row.machines.map((machine) =>
			intl.formatMessage(sessionSwitcherMessages.machine, {
				machine: machine.machine,
				terminals: machine.terminals,
			}),
		),
	];
}

/**
 * Stop Session or Delete Session: the Session by its label, what the change ends, on each machine
 * once a remote one runs its terminals, then what it keeps. Cancel holds the focus, since neither
 * change can be undone.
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
	let machines: readonly string[] = [];
	let kept: string | null;
	if (kind === 'delete') {
		consequence = intl.formatMessage(sessionSwitcherMessages.deleteWhat);
		machines = keptMachineLines(intl, row);
		kept = intl.formatMessage(sessionSwitcherMessages.deleteKept);
	} else if (row.terminals === null) {
		// A Session whose terminals were not read says only what it keeps.
		consequence = null;
		kept = intl.formatMessage(sessionSwitcherMessages.stopKept);
	} else {
		// A machine whose node serves none of its terminals keeps them running.
		const away = row.machines
			.filter((machine) => !machine.reachable)
			.reduce((sum, machine) => sum + machine.terminals, 0);
		const stopping = Math.max(row.terminals - away, 0);
		consequence =
			stopping === 0 && row.terminals > 0
				? intl.formatMessage(sessionSwitcherMessages.stopNone)
				: intl.formatMessage(sessionSwitcherMessages.stopTerminals, { terminals: stopping });
		machines = machineLines(intl, row, row.terminals);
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
						{machines.map((line) => (
							<span className={styles['line']} key={line}>
								{line}
							</span>
						))}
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
