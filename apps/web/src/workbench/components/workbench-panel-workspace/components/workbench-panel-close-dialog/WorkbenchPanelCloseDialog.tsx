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

import { WorkbenchConfirmationOption } from '../../../workbench-confirmation-option/WorkbenchConfirmationOption';
import type { WorkbenchPanelWorkspaceView } from '../../types/panel-workspace-view';
import styles from './WorkbenchPanelCloseDialog.module.css';

interface WorkbenchPanelCloseDialogProps {
	readonly view: WorkbenchPanelWorkspaceView;
}

/** Names what closes and where, then what closing ends, in the TUI's order. */
export function WorkbenchPanelCloseDialog({
	view,
}: WorkbenchPanelCloseDialogProps): React.ReactNode {
	// The question keeps its words while the dialog fades out after the person answered it.
	const [close, setClose] = React.useState(view.pendingClose);
	const [stopAsking, setStopAsking] = React.useState(false);
	const closeButton = React.useRef<HTMLButtonElement>(null);
	if (view.pendingClose !== null && view.pendingClose !== close) {
		setClose(view.pendingClose);
		// A question that only follows its Panel's new name keeps the box as the person left it.
		if (view.pendingClose.question !== close?.question) setStopAsking(false);
	}
	return (
		<AlertDialog
			onOpenChange={(open) => {
				if (!open) {
					view.cancelClose();
				}
			}}
			open={view.pendingClose !== null}
		>
			<AlertDialogContent className={styles['content']} initialFocus={closeButton}>
				<AlertDialogHeader className={styles['header']}>
					<AlertDialogTitle className={styles['title']}>
						{view.messages.closeTitle}
					</AlertDialogTitle>
					{close === null ? null : (
						<AlertDialogDescription className={styles['description']}>
							<span className={styles['target']}>{close.target.name}</span>
							<span className={styles['line']}>{view.messages.closeTab(close.tabTitle)}</span>
							{close.dissolvesTab ? (
								<span className={styles['lastPanel']}>{view.messages.closeLastPanel}</span>
							) : null}
							<span className={styles['consequence']}>
								{view.messages.closeWarning(close.impact)}
							</span>
						</AlertDialogDescription>
					)}
				</AlertDialogHeader>
				{close?.offersStopAsking === true ? (
					<WorkbenchConfirmationOption
						checked={stopAsking}
						description={view.messages.closeStopAskingEffect}
						label={view.messages.closeStopAsking}
						onCheckedChange={setStopAsking}
					/>
				) : null}
				<AlertDialogFooter className={styles['footer']}>
					{/* Escape cancels; Close holds the focus, so Enter closes as in the TUI. */}
					<AlertDialogCancel>
						{view.messages.cancel}
						<Kbd aria-hidden='true' className={styles['shortcut']}>
							Esc
						</Kbd>
					</AlertDialogCancel>
					<AlertDialogAction
						onClick={() => view.confirmClose(stopAsking)}
						ref={closeButton}
						variant='destructive'
					>
						{view.messages.close}
						<Kbd aria-hidden='true' className={styles['shortcut']}>
							Enter
						</Kbd>
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
