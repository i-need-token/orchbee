import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { CreateProjectDialog } from './components/create-project-dialog/CreateProjectDialog';
import type { WorkbenchProjectCreationView } from './hooks/useWorkbenchProjectCreation';
import type { WorkbenchProjectCreationMessages } from './types/workbench-project-creation-messages';
import styles from './WorkbenchProjectCreation.module.css';

interface WorkbenchProjectCreationProps {
	readonly messages: WorkbenchProjectCreationMessages;
	readonly view: WorkbenchProjectCreationView;
}

/** The dialogs of Open Folder: the folder's path where the host has no picker, or why it failed. */
export function WorkbenchProjectCreation({
	messages,
	view: { dismissFailure, failure, pathForm },
}: WorkbenchProjectCreationProps): ReactNode {
	return (
		<>
			{pathForm === null ? null : (
				<CreateProjectDialog
					help={pathForm.help}
					messages={messages}
					onClose={pathForm.close}
					onPathChange={pathForm.setPath}
					onSubmit={pathForm.submit}
					path={pathForm.path}
					refusal={
						pathForm.refusal === null ? null : messages.folderRefusalMessages[pathForm.refusal]
					}
					title={pathForm.title}
				/>
			)}
			{failure === null ? null : (
				<AlertDialog
					onOpenChange={(open) => {
						if (!open) dismissFailure();
					}}
					open
				>
					<AlertDialogContent
						className={styles['alertContent']}
						data-slot='workbench-project-folder-acquisition-failure'
					>
						<AlertDialogHeader className={styles['alertHeader']}>
							<AlertDialogTitle className={styles['alertTitle']}>
								{messages.folderAcquisitionFailureTitle}
							</AlertDialogTitle>
							<AlertDialogDescription className={styles['alertDescription']}>
								{messages.folderAcquisitionFailureMessages[failure]}
							</AlertDialogDescription>
						</AlertDialogHeader>
						<AlertDialogFooter className={styles['alertFooter']}>
							<AlertDialogAction onClick={dismissFailure}>
								{messages.folderAcquisitionFailureDismiss}
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			)}
		</>
	);
}
