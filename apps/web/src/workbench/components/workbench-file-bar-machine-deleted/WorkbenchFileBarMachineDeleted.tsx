import { fileBarMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, DropdownMenu, DropdownMenuTrigger } from '@orchbee/ui/components';
import * as React from 'react';

import type { WorkbenchActionMenuEntry } from '../../types/workbench-action-menu';
import { workbenchMachineList } from '../../utils/workbenchMachineList';
import { WorkbenchActionDropdownMenuContent } from '../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import styles from './WorkbenchFileBarMachineDeleted.module.css';

/** The active Workspace's machine was deleted, so the File Bar has no files to show. */
export interface WorkbenchFileBarMachineDeletedState {
	/** The Workspace's Change machine entry; absent where the Session changes no machine. */
	readonly menu: WorkbenchActionMenuEntry | undefined;
}

interface WorkbenchFileBarMachineDeletedProps {
	/** Null while the active Workspace's machine stands, when it shows nothing. */
	readonly deleted: WorkbenchFileBarMachineDeletedState | null;
	/** Each increase while it shows moves focus to its button. */
	readonly focusRequest: number;
}

/**
 * What the File Bar shows in place of its views while the active Workspace's machine was deleted:
 * one plain line that says so, and Move to another machine…, which opens the Workspace's Change
 * machine list, the list its menu opens. It stays mounted for as long as the File Bar shows, so a
 * focus request made while the Workspace's views showed moves no focus as it appears.
 */
export function WorkbenchFileBarMachineDeleted({
	deleted,
	focusRequest,
}: WorkbenchFileBarMachineDeletedProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const buttonReference = React.useRef<HTMLButtonElement>(null);
	const lastFocusRequest = React.useRef(0);
	React.useLayoutEffect(() => {
		if (focusRequest === lastFocusRequest.current) return;
		lastFocusRequest.current = focusRequest;
		if (focusRequest > 0) buttonReference.current?.focus({ preventScroll: true });
	}, [focusRequest]);
	if (deleted === null) return null;
	const list = deleted.menu === undefined ? undefined : workbenchMachineList(deleted.menu);
	// A dialog the list opened, such as the save question before the Workspace's files move, keeps the
	// focus it takes as the list closes; Base UI would otherwise return it to the button.
	const finalFocus = (): boolean => {
		const document = buttonReference.current?.ownerDocument;
		return (
			document !== undefined &&
			document.querySelector('[role="dialog"], [role="alertdialog"]') === null
		);
	};
	return (
		<div className={styles['root']} data-slot='workbench-file-bar-machine-deleted'>
			<p className={styles['text']}>{intl.formatMessage(fileBarMessages.machineDeleted)}</p>
			{list === undefined ? null : (
				<DropdownMenu onOpenChange={(open) => list.onOpenChange?.(open)}>
					<DropdownMenuTrigger render={<Button ref={buttonReference} type='button' />}>
						{intl.formatMessage(fileBarMessages.machineDeletedMove)}
					</DropdownMenuTrigger>
					<WorkbenchActionDropdownMenuContent
						align='start'
						entries={list.entries}
						finalFocus={finalFocus}
						side='bottom'
					/>
				</DropdownMenu>
			)}
		</div>
	);
}
