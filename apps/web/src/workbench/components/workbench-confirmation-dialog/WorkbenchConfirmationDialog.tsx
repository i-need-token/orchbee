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
import styles from './WorkbenchConfirmationDialog.module.css';

/** A terminal a question acts on, by the name the Workbench shows it by and its Workspace's name. */
export interface WorkbenchConfirmationTerminal {
	readonly key: string;
	readonly title: string;
	readonly workspaceName: string;
}

interface WorkbenchConfirmationDialogProps {
	/**
	 * The question appeared on its own, after the request that raised it left the person's hands, so
	 * its confirm answer counts only once it has shown for a second with no other key pressed on it.
	 */
	readonly appearsOnItsOwn: boolean;
	readonly cancelLabel: string;
	readonly confirmLabel: string;
	/** The answer whose button holds the initial focus, so Enter gives it. */
	readonly defaultAnswer: 'cancel' | 'confirm';
	readonly description: string;
	readonly onCancel: () => void;
	readonly onConfirm: () => void;
	/** The terminals the confirm answer acts on, listed under the description; absent for none. */
	readonly terminals?: readonly WorkbenchConfirmationTerminal[] | undefined;
	readonly title: string;
}

/**
 * A question the Workbench asks before it acts, in the destructive tone, with the answer
 * `defaultAnswer` names focused so Enter gives it, as in the TUI, and the terminals it acts on
 * where it names them. Esc and Cancel answer at once; a question that appeared on its own takes its
 * confirm answer only once it has shown for a second, so a key meant for a terminal never answers
 * it.
 */
export function WorkbenchConfirmationDialog({
	appearsOnItsOwn,
	cancelLabel,
	confirmLabel,
	defaultAnswer,
	description,
	onCancel,
	onConfirm,
	terminals,
	title,
}: WorkbenchConfirmationDialogProps): React.ReactNode {
	const focused = React.useRef<HTMLButtonElement>(null);
	const armed = useArmedChoice('open');
	const confirm = (): void => {
		if (appearsOnItsOwn && !armed.now) {
			armed.restart();
			return;
		}
		onConfirm();
	};
	return (
		<AlertDialog
			open
			onOpenChange={(open) => {
				if (!open) onCancel();
			}}
		>
			<AlertDialogContent
				className={styles['content']}
				initialFocus={focused}
				onKeyDownCapture={(event) => {
					// Every key but Enter and Escape starts the second again.
					if (appearsOnItsOwn && event.key !== 'Enter' && event.key !== 'Escape') armed.restart();
				}}
			>
				<AlertDialogHeader className={styles['header']}>
					<AlertDialogTitle className={styles['title']}>{title}</AlertDialogTitle>
					<AlertDialogDescription className={styles['description']}>
						{description}
					</AlertDialogDescription>
				</AlertDialogHeader>
				{terminals === undefined || terminals.length === 0 ? null : (
					<ul className={styles['terminals']} data-slot='workbench-confirmation-terminals'>
						{terminals.map((terminal) => (
							<li className={styles['terminal']} key={terminal.key}>
								<span className={styles['terminalTitle']}>{terminal.title}</span>
								<span className={styles['terminalWorkspace']}>{terminal.workspaceName}</span>
							</li>
						))}
					</ul>
				)}
				<AlertDialogFooter className={styles['footer']}>
					<AlertDialogCancel
						ref={defaultAnswer === 'cancel' ? focused : undefined}
						onClick={onCancel}
					>
						{cancelLabel}
						<Kbd aria-hidden='true' className={styles['shortcut']}>
							Esc
						</Kbd>
					</AlertDialogCancel>
					<AlertDialogAction
						ref={defaultAnswer === 'confirm' ? focused : undefined}
						variant='destructive'
						onClick={confirm}
					>
						{confirmLabel}
						{defaultAnswer === 'confirm' ? (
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
