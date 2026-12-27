import { useState, type ReactNode } from 'react';

import type { WorkbenchProject } from '../../../project-workspace';
import { NameDialog } from '../name-dialog/NameDialog';
import type { WorkbenchProjectNavigationMessages } from '../workbench-sidebar/types/workbench-sidebar-types';

interface ProjectRenameDialogProps {
	readonly messages: WorkbenchProjectNavigationMessages;
	readonly onClose: () => void;
	readonly onRename: (projectId: string, name: string) => void;
	readonly project: WorkbenchProject;
}

/** Asks for a Project's new name, for its heading in the Sidebar and its tile in the rail. */
export function ProjectRenameDialog({
	messages,
	onClose,
	onRename,
	project,
}: ProjectRenameDialogProps): ReactNode {
	const [name, setName] = useState(project.name);
	return (
		<NameDialog
			blank={{ kind: 'refuse', reason: messages.nameRequired }}
			messages={messages}
			name={name}
			onClose={onClose}
			onNameChange={setName}
			onSubmit={(submitted) => {
				onRename(project.id, submitted);
				onClose();
			}}
			submitLabel={messages.renameSubmit}
			title={messages.projectRenameTitle}
		/>
	);
}
