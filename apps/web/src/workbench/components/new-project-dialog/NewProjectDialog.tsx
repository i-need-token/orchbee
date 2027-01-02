import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { useRef, useState, type ReactNode } from 'react';

import { NameDialog } from '../name-dialog/NameDialog';

interface NewProjectDialogProps {
	readonly onClose: () => void;
	/** Makes the Project and takes the keyboard to it. */
	readonly onCreate: (name: string) => void;
}

/** Asks for the name of a new Project, which is all it needs: its Workspaces come later. */
export function NewProjectDialog({ onClose, onCreate }: NewProjectDialogProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [name, setName] = useState('');
	const created = useRef(false);
	return (
		<NameDialog
			blank={{ kind: 'refuse', reason: intl.formatMessage(workbenchMessages.nameRequired) }}
			finalFocus={() => (created.current ? false : null)}
			messages={{
				cancel: intl.formatMessage(workbenchMessages.resourceCancel),
				close: intl.formatMessage(workbenchMessages.resourceClose),
				nameTooLong: intl.formatMessage(workbenchMessages.nameTooLong),
			}}
			name={name}
			onClose={onClose}
			onNameChange={setName}
			onSubmit={(submitted) => {
				created.current = true;
				onCreate(submitted);
				onClose();
			}}
			placeholder={intl.formatMessage(workbenchMessages.projectNewName)}
			submitLabel={intl.formatMessage(workbenchMessages.resourceCreate)}
			title={intl.formatMessage(workbenchMessages.projectNewTitle)}
		/>
	);
}
