import { sessionSwitcherMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { WorkbenchSessionSwitcherView } from '../../hooks/useWorkbenchSessionSwitcher';
import { isDefaultSession, SESSION_LABEL_LIMIT } from '../../model/workbench-session-rows';
import { NameDialog } from '../name-dialog/NameDialog';
import { SessionConfirmDialog } from './components/session-confirm-dialog/SessionConfirmDialog';
import { SessionNewDialog } from './components/session-new-dialog/SessionNewDialog';

interface WorkbenchSessionDialogsProps {
	readonly switcher: WorkbenchSessionSwitcherView;
}

/**
 * The dialog the Session switcher's menu opens over the window: New Session, Rename Session, or the
 * confirmation of Stop Session or Delete Session. Each returns focus to the switcher as it closes.
 */
export function WorkbenchSessionDialogs({ switcher }: WorkbenchSessionDialogsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const dialog = switcher.dialog;
	const finalFocus = () => switcher.triggerReference.current;
	if (dialog === null) return null;
	if (dialog.kind === 'new') {
		return (
			<SessionNewDialog
				finalFocus={finalFocus}
				onCancel={switcher.closeDialog}
				onCreate={switcher.create}
				sessions={switcher.rows}
			/>
		);
	}
	if (dialog.kind === 'rename') {
		// What the switcher shows once the display name is cleared.
		const shown = isDefaultSession(dialog.row.name)
			? intl.formatMessage(sessionSwitcherMessages.defaultLabel)
			: dialog.row.name;
		return (
			<NameDialog
				blank={{
					help: intl.formatMessage(sessionSwitcherMessages.renameHelp, {
						name: dialog.row.name,
						shown,
					}),
					kind: 'accept',
				}}
				finalFocus={finalFocus}
				limit={SESSION_LABEL_LIMIT}
				messages={{
					cancel: intl.formatMessage(sessionSwitcherMessages.cancel),
					close: intl.formatMessage(sessionSwitcherMessages.close),
					nameTooLong: intl.formatMessage(sessionSwitcherMessages.labelTooLong),
				}}
				name={dialog.text}
				onClose={switcher.closeDialog}
				onNameChange={switcher.setRenameText}
				onSubmit={switcher.rename}
				placeholder={shown}
				submitLabel={intl.formatMessage(sessionSwitcherMessages.renameSubmit)}
				title={intl.formatMessage(sessionSwitcherMessages.renameTitle)}
			/>
		);
	}
	return (
		<SessionConfirmDialog
			finalFocus={finalFocus}
			kind={dialog.kind}
			onCancel={switcher.closeDialog}
			onConfirm={switcher.confirm}
			row={dialog.row}
		/>
	);
}
