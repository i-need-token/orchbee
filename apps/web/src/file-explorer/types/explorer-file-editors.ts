import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';

import type { FileResource, FileWorkspaceSession } from '../../file-session';

/**
 * Where the Explorer's files are: the Workspace whose overlay shows them, and the terminal, by its
 * Presentation, whose files they are, or null for the Workspace's own.
 */
type ExplorerFilesPlace = Pick<FileWorkspaceSession, 'terminal' | 'workspaceId'>;

/**
 * The window's editors, where the Explorer's compare commands and Open With show files where the
 * Explorer reads them. Like VS Code, the window keeps one file to compare others with, which its
 * editor tabs choose too.
 */
export interface ExplorerFileEditors {
	/** Select for Compare: chooses the file to compare others with. */
	readonly chooseToCompare: (place: ExplorerFilesPlace, resource: FileResource) => void;
	/** Compare Selected: opens a diff of two files, the first on the left. */
	readonly compare: (
		place: ExplorerFilesPlace,
		left: FileResource,
		right: FileResource,
	) => Promise<ActionResult<void>>;
	/**
	 * Compare with Selected: opens a diff of the chosen file, on the left, and this one; null while no
	 * file this one can compare with is chosen.
	 */
	readonly compareWithChosen: (
		place: ExplorerFilesPlace,
		resource: FileResource,
	) => Promise<ActionResult<void>> | null;
	/** Whether a file is chosen that this one can compare with: one of the Workspace, on its machine. */
	readonly hasChosen: (place: ExplorerFilesPlace, resource: FileResource) => boolean;
	/** Open in Browser: shows an HTML file as a web page. */
	readonly openInBrowser: (
		context: ActionExecutionContext,
		place: ExplorerFilesPlace,
		resource: FileResource,
	) => Promise<ActionResult<void>>;
	/** Whether the window shows a file as a web page: an HTML file on a machine whose files it loads. */
	readonly opensInBrowser: (place: ExplorerFilesPlace, resource: FileResource) => boolean;
	/** Open With: asks which editor to open a file in, and opens it there. */
	readonly openWith: (
		context: ActionExecutionContext,
		place: ExplorerFilesPlace,
		resource: FileResource,
	) => Promise<ActionResult<void>>;
}
