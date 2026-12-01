import type { ActionInvocation, ActionResult } from '@orchbee/actions';
import { fileOverlayMessages, type IntlShape } from '@orchbee/i18n';

import { splitFileTabPath, type FileOverlayOpenFile, type FileTabSide } from '../../file-overlay';
import type { WorkbenchWorkspaceTabs } from './useWorkbenchFileOverlay';

/** One of the two files a comparison shows. */
export interface WorkbenchComparedFile {
	/** The gesture that admits the file from outside the Workspace's root, as a tab's. */
	readonly grant?: Extract<
		Parameters<FileOverlayOpenFile>[0],
		{ readonly change: unknown }
	>['grant'];
	/** A file, a version of one, or a new file's text. */
	readonly side: Extract<FileTabSide, { readonly kind: 'file' | 'git' | 'history' | 'untitled' }>;
}

interface WorkbenchFileComparisonsOptions {
	readonly openFile: FileOverlayOpenFile;
	readonly readIntl: () => IntlShape;
	/** A Workspace's overlay tabs. */
	readonly tabsOf: (workspaceId: string) => WorkbenchWorkspaceTabs;
}

function nameOf({ side }: WorkbenchComparedFile): string {
	return side.kind === 'untitled' ? side.name : splitFileTabPath(side.resource.path).name;
}

/**
 * The window's comparisons of two files, each a pinned diff of its Workspace's overlay, and the one
 * file to compare others with, as VS Code's Select for Compare keeps one until it chooses another. A
 * Workspace's overlay shows its own files, so the file chosen in one is not offered in another.
 */
export class WorkbenchFileComparisons {
	#chosen: { readonly file: WorkbenchComparedFile; readonly workspaceId: string } | null = null;
	readonly #options: WorkbenchFileComparisonsOptions;

	constructor(options: WorkbenchFileComparisonsOptions) {
		this.#options = options;
	}

	/** Chooses the file that others of its Workspace compare with, on their left. */
	choose(workspaceId: string, file: WorkbenchComparedFile): void {
		this.#chosen = { file, workspaceId };
	}

	/** The file chosen in a Workspace; null for none, and for a new file's text that is gone. */
	chosen(workspaceId: string): WorkbenchComparedFile | null {
		if (this.#chosen?.workspaceId !== workspaceId) return null;
		const { file } = this.#chosen;
		const { side } = file;
		if (side.kind !== 'untitled') return file;
		const { tabs } = this.#options.tabsOf(workspaceId).store.state.getState().tabs;
		return tabs.some(({ input }) => input.kind === 'untitled' && input.name === side.name)
			? file
			: null;
	}

	/** Opens the diff of two files with the keys. */
	compare(
		workspaceId: string,
		left: WorkbenchComparedFile,
		right: WorkbenchComparedFile,
		invocation: ActionInvocation,
	): Promise<ActionResult<void>> {
		const { openFile, readIntl } = this.#options;
		const title = readIntl().formatMessage(fileOverlayMessages.compareTitle, {
			left: nameOf(left),
			right: nameOf(right),
		});
		return openFile(
			{
				change: { kind: 'change', left: left.side, right: right.side, title },
				focus: true,
				grant: left.grant ?? right.grant,
				preview: false,
				workspaceId,
			},
			invocation,
		).completion;
	}
}
