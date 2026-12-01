import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';

import type { FileResource } from '../../file-session';

/**
 * The window's editors, where the Explorer's compare commands and Open With show files. Like VS Code,
 * the window keeps one file to compare others with, which its editor tabs choose too.
 */
export interface ExplorerFileEditors {
	/** Select for Compare: chooses the file to compare others with. */
	readonly chooseToCompare: (workspaceId: string, resource: FileResource) => void;
	/** Compare Selected: opens a diff of two files, the first on the left. */
	readonly compare: (
		workspaceId: string,
		left: FileResource,
		right: FileResource,
	) => Promise<ActionResult<void>>;
	/**
	 * Compare with Selected: opens a diff of the chosen file, on the left, and this one; null while no
	 * file is chosen.
	 */
	readonly compareWithChosen: (
		workspaceId: string,
		resource: FileResource,
	) => Promise<ActionResult<void>> | null;
	/** Whether a file of the Workspace is chosen to compare others with. */
	readonly hasChosen: (workspaceId: string) => boolean;
	/** Open With: asks which editor to open a file in, and opens it there. */
	readonly openWith: (
		context: ActionExecutionContext,
		workspaceId: string,
		resource: FileResource,
	) => Promise<ActionResult<void>>;
}
