import { useOrchbeeIntl, workbenchMessages, type IntlShape } from '@orchbee/i18n';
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

import type { WorkbenchMachineMoveModel } from '../../hooks/useWorkbenchMachineMove';
import { formatWorkbenchMachineMoveNames } from '../../utils/formatWorkbenchMachineMoveNames';
import styles from './WorkbenchMachineMoveDialog.module.css';

interface WorkbenchMachineMoveDialogProps {
	readonly move: WorkbenchMachineMoveModel;
}

/** What becomes of the terminals and web pages, those that go along first, by name; one line each. */
function outcomeLines(
	intl: IntlShape,
	{ pages, terminals }: Pick<WorkbenchMachineMoveModel, 'pages' | 'terminals'>,
): readonly string[] {
	const told = terminals === 'reading' ? null : terminals;
	const lines: string[] = [];
	const say = (
		descriptor:
			| typeof workbenchMessages.machineMovePages
			| typeof workbenchMessages.machineMoveRunning
			| typeof workbenchMessages.machineMoveTerminals
			| typeof workbenchMessages.machineMoveUnknown,
		names: readonly string[],
	): void => {
		if (names.length === 0) return;
		lines.push(
			intl.formatMessage(descriptor, {
				count: names.length,
				names: formatWorkbenchMachineMoveNames(intl, names),
			}),
		);
	};
	const idle = told?.idle ?? null;
	if (idle === null) lines.push(intl.formatMessage(workbenchMessages.machineMoveUntold));
	else say(workbenchMessages.machineMoveTerminals, idle);
	say(workbenchMessages.machineMovePages, pages);
	say(workbenchMessages.machineMoveRunning, told?.running ?? []);
	say(workbenchMessages.machineMoveUnknown, told?.unknown ?? []);
	return lines;
}

/**
 * Asks before a Workspace goes to another machine: the Workspace and the machine in the title, what
 * the change always does, and, checked at first, whether the idle terminals and the web pages go
 * along, with what becomes of each beneath. Move holds the keys from the start, so Enter moves, as in
 * the TUI, also while the Session still tells which terminals are idle; what it tells fills in, and
 * the choice goes once nothing can go along.
 */
export function WorkbenchMachineMoveDialog({
	move,
}: WorkbenchMachineMoveDialogProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { machineName, pages, terminals, workspace } = move;
	const idle = terminals === 'reading' ? null : terminals.idle;
	const offered = idle === null || idle.length + pages.length > 0;
	const [along, setAlong] = React.useState(true);
	const moveButton = React.useRef<HTMLButtonElement>(null);
	const outcome = React.useId();
	return (
		<AlertDialog
			open
			onOpenChange={(open) => {
				if (!open) move.onCancel();
			}}
		>
			<AlertDialogContent
				className={styles['content']}
				finalFocus={move.finalFocus}
				initialFocus={moveButton}
			>
				<AlertDialogHeader className={styles['header']}>
					<AlertDialogTitle className={styles['title']}>
						{machineName === null
							? intl.formatMessage(workbenchMessages.machineMoveTitleHere, { workspace })
							: intl.formatMessage(workbenchMessages.machineMoveTitle, {
									machine: machineName,
									workspace,
								})}
					</AlertDialogTitle>
					<AlertDialogDescription className={styles['description']}>
						{intl.formatMessage(workbenchMessages.machineMoveNewTerminals)}
					</AlertDialogDescription>
				</AlertDialogHeader>
				<div className={styles['along']}>
					{offered ? (
						<label className={styles['checkbox']}>
							<Checkbox aria-describedby={outcome} checked={along} onCheckedChange={setAlong} />
							{idle === null
								? intl.formatMessage(workbenchMessages.machineMoveAlongUntold, {
										pages: pages.length,
									})
								: intl.formatMessage(workbenchMessages.machineMoveAlong, {
										both: idle.length > 0 && pages.length > 0,
										pages: pages.length,
										terminals: idle.length,
									})}
						</label>
					) : null}
					<div
						className={styles['outcome']}
						data-under={offered ? 'checkbox' : undefined}
						id={outcome}
					>
						{outcomeLines(intl, { pages, terminals }).map((line) => (
							<p key={line}>{line}</p>
						))}
					</div>
				</div>
				{terminals === 'reading' ? (
					<p aria-live='polite' className={styles['reading']}>
						{intl.formatMessage(workbenchMessages.machineMoveReading)}
					</p>
				) : null}
				<AlertDialogFooter className={styles['footer']}>
					<AlertDialogCancel>
						{intl.formatMessage(workbenchMessages.panelCancel)}
						<Kbd aria-hidden='true' className={styles['shortcut']}>
							Esc
						</Kbd>
					</AlertDialogCancel>
					<AlertDialogAction ref={moveButton} onClick={() => move.onConfirm(offered && along)}>
						{intl.formatMessage(workbenchMessages.machineMoveConfirm)}
						<Kbd aria-hidden='true' className={styles['shortcut']}>
							Enter
						</Kbd>
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
