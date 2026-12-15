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

import type { WorkbenchPanelWorkspaceView } from '../../types/panel-workspace-view';
import styles from './WorkbenchPanelCloseDialog.module.css';

interface WorkbenchPanelCloseDialogProps {
	readonly view: WorkbenchPanelWorkspaceView;
}

/** The most names of a Panel's contents the question lists before it counts the rest. */
const LISTED_CONTENTS = 8;

/**
 * Names what closes and where, then what closing ends, in the TUI's order. A Panel of several
 * contents closes them all, so the question lists each, counting those past the first eight.
 */
export function WorkbenchPanelCloseDialog({
	view,
}: WorkbenchPanelCloseDialogProps): React.ReactNode {
	// The question keeps its words while the dialog fades out after the person answered it.
	const [close, setClose] = React.useState(view.pendingClose);
	const closeButton = React.useRef<HTMLButtonElement>(null);
	if (view.pendingClose !== null && view.pendingClose !== close) {
		setClose(view.pendingClose);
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
							{close.targets.slice(0, LISTED_CONTENTS).map((target) => (
								<span className={styles['target']} key={target.id}>
									{target.name}
								</span>
							))}
							{close.targets.length > LISTED_CONTENTS ? (
								<span className={styles['target']}>
									{view.messages.contentsOverflowLabel(close.targets.length - LISTED_CONTENTS)}
								</span>
							) : null}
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
				<AlertDialogFooter className={styles['footer']}>
					{/* Escape cancels; Close holds the focus, so Enter closes as in the TUI. */}
					<AlertDialogCancel>
						{view.messages.cancel}
						<Kbd aria-hidden='true' className={styles['shortcut']}>
							Esc
						</Kbd>
					</AlertDialogCancel>
					<AlertDialogAction onClick={view.confirmClose} ref={closeButton} variant='destructive'>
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
