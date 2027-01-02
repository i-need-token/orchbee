import type { WorkbenchDirectoryRefusal } from '../../../model/readWorkbenchDirectoryRefusal';
import type { WorkbenchProjectFolderAcquisitionFailureCode } from '../../../types/workbench-project-folder-acquisition';

/** What the Project creation dialogs say, prepared in the window's language. */
export interface WorkbenchProjectCreationMessages {
	readonly cancel: string;
	readonly close: string;
	readonly create: string;
	readonly folderAcquisitionFailureDismiss: string;
	readonly folderAcquisitionFailureMessages: Readonly<
		Record<WorkbenchProjectFolderAcquisitionFailureCode, string>
	>;
	readonly folderAcquisitionFailureTitle: string;
	/** Why the Server refused a typed folder, in the words the TUI shows under its folder field. */
	readonly folderRefusalMessages: Readonly<Record<WorkbenchDirectoryRefusal, string>>;
	readonly projectCreateDescription: string;
	readonly projectCreatePath: string;
	readonly projectCreatePathDescription: string;
	readonly projectCreatePathPlaceholder: string;
	readonly projectCreateTitle: string;
}
