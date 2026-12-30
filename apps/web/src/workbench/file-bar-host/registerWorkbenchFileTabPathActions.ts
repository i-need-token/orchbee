import {
	defineAction,
	type ActionAvailability,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { fileOverlayMessages } from '@orchbee/i18n';

import { fileTabFile, type FileTab, type FileTabs } from '../../file-overlay';
import {
	isFilePathWithin,
	readFileSnapshot,
	relativeFilePath,
	type FileResource,
	type FileSessionRegistry,
} from '../../file-session';
import {
	WORKBENCH_ACTION_IDS,
	workbenchFileOverlayTabInput,
	type WorkbenchActionCatalog,
	type WorkbenchFileOverlayTabInput,
} from '../actions/workbench-action-ids';
import { actedFileTabs, namedFileTab } from './file-overlay-tab-targets';

interface RegisterWorkbenchFileTabPathActionsOptions {
	readonly clipboard: Pick<Clipboard, 'writeText'> & {
		/** This computer's line break, which separates several paths. */
		readonly lineBreak: '\n' | '\r\n';
	};
	/** Shows the Explorer with a file selected. */
	readonly revealInExplorer: (resource: FileResource) => void;
	readonly scope: ActionScope;
	readonly sessions: Pick<FileSessionRegistry, 'hold'>;
	/** The shown overlay's tabs now. */
	readonly tabs: () => FileTabs;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	/** The Workspace whose overlay shows; a tab named in another one is not offered. */
	readonly workspaceId: string;
}

const FILE_CATEGORY = { id: 'file', title: fileOverlayMessages.categoryFile };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };
/** The tab is gone, or the overlay that showed it is no longer shown. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };
/** The machine did not tell the Workspace's root, as while it is out of reach. */
const ROOT_UNAVAILABLE: ActionResult<void> = {
	failure: { code: 'root-unavailable' },
	kind: 'failed',
};

/**
 * The file whose path a tab has: the one it shows, or the one a diff's right side is a version of in
 * Git or Local History, which VS Code's file systems for both name by the file's own path.
 */
function namedFile(tab: FileTab | undefined): FileResource | null {
	if (tab === undefined) return null;
	const { input } = tab;
	if (input.kind === 'change' && (input.right.kind === 'git' || input.right.kind === 'history')) {
		return input.right.resource;
	}
	return fileTabFile(input)?.resource ?? null;
}

/**
 * VS Code's Copy Path and Copy Relative Path, and its Reveal in Explorer View, on a tab of the shown
 * Workspace's overlay: the one its menu is for, or the active one. A menu's Copy Path copies the files
 * of the tabs selected with its tab too, one to a line. The paths below the root of the tab's files,
 * the Workspace's or its terminal's, as it is when they run, are relative to it; a file outside it
 * keeps its whole path and is not in the Explorer, where VS Code reveals nothing either. That root
 * moves as a shell changes directory, so a Panel's title, which stays, names the folder it says its
 * file is in, and its copy starts there.
 */
export function registerWorkbenchFileTabPathActions({
	clipboard,
	revealInExplorer,
	scope,
	sessions,
	tabs,
	typedRuntime,
	workspaceId,
}: RegisterWorkbenchFileTabPathActionsOptions): readonly ActionDisposable[] {
	const execution = {
		concurrency: 'parallel',
		concurrencyKey: (input: WorkbenchFileOverlayTabInput) =>
			input === undefined ? `${workspaceId}:active` : `${input.workspaceId}:${input.tabId}`,
		mode: 'foreground',
	} as const;
	const tab = (input: WorkbenchFileOverlayTabInput): FileTab | undefined =>
		namedFileTab(tabs(), workspaceId, input);
	/**
	 * The files whose paths a copy takes, the named tab's first. VS Code copies a change's alone, leaves
	 * changes out among several, and takes the active tab's alone from a key.
	 */
	const copied = (input: WorkbenchFileOverlayTabInput): readonly FileResource[] => {
		const named = tab(input);
		const file = namedFile(named);
		if (named === undefined || file === null) return [];
		if (input === undefined || named.input.kind === 'change') return [file];
		const [, ...others] = actedFileTabs(tabs(), workspaceId, input);
		return [
			file,
			...others.flatMap((other) => (other.input.kind === 'change' ? [] : (namedFile(other) ?? []))),
		];
	};
	const offered = (file: unknown): ActionAvailability => (file === null ? HIDDEN : ENABLED);
	/**
	 * The root and path rules of the files a tab shows, the Workspace's or its terminal's, now; null once
	 * the execution or the wait for them ends.
	 */
	const snapshot = async (named: FileTab | undefined, signal: AbortSignal) => {
		const hold = sessions.hold(workspaceId, named?.terminal ?? null);
		try {
			return await readFileSnapshot(hold.session, signal);
		} finally {
			hold.release();
		}
	};
	const copy = async (
		context: ActionExecutionContext,
		paths: readonly string[],
	): Promise<ActionResult<void>> => {
		context.markCommitted();
		try {
			await clipboard.writeText(paths.join(clipboard.lineBreak));
		} catch {
			return { failure: { code: 'clipboard-write-failed' }, kind: 'failed' };
		}
		return COMPLETED;
	};
	return [
		typedRuntime.register(
			scope,
			defineAction({
				category: FILE_CATEGORY,
				execution,
				getAvailability: (_context, input) => offered(namedFile(tab(input))),
				handler: {
					execute: (context, input) => {
						const paths = copied(input).map(({ path }) => path);
						return paths.length === 0 ? SCOPE_CHANGED : copy(context, paths);
					},
				},
				// VS Code parity: copyFilePath, and workbench.action.files.copyPathOfActiveFile.
				id: WORKBENCH_ACTION_IDS.copyFileOverlayTabPath,
				input: workbenchFileOverlayTabInput,
				title: fileOverlayMessages.copyActivePath,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: FILE_CATEGORY,
				execution,
				getAvailability: (_context, input) => offered(namedFile(tab(input))),
				handler: {
					execute: async (context, input) => {
						const paths = copied(input).map(({ path }) => path);
						if (paths.length === 0) return SCOPE_CHANGED;
						const read = await snapshot(tab(input), context.signal);
						if (read === null) return ROOT_UNAVAILABLE;
						const { root, rules } = read;
						const folder = input?.folder;
						return copy(
							context,
							paths.map((path) => {
								if (folder !== undefined && isFilePathWithin(path, folder, rules)) {
									return relativeFilePath(path, folder, rules);
								}
								return root.state === 'none' ? path : relativeFilePath(path, root.path, rules);
							}),
						);
					},
				},
				// VS Code parity: copyRelativeFilePath.
				id: WORKBENCH_ACTION_IDS.copyFileOverlayTabRelativePath,
				input: workbenchFileOverlayTabInput,
				title: fileOverlayMessages.copyActiveRelativePath,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: FILE_CATEGORY,
				execution,
				getAvailability: (_context, input) => {
					const named = tab(input);
					return offered(named === undefined ? null : fileTabFile(named.input));
				},
				handler: {
					execute: async (context, input) => {
						const named = tab(input);
						const file = named === undefined ? null : fileTabFile(named.input);
						if (file === null) return SCOPE_CHANGED;
						const read = await snapshot(named, context.signal);
						if (read === null || read.root.state === 'none') return UNCHANGED;
						const { path } = file.resource;
						if (!isFilePathWithin(path, read.root.path, read.rules)) return UNCHANGED;
						context.markCommitted();
						revealInExplorer(file.resource);
						return COMPLETED;
					},
				},
				// VS Code parity: revealInExplorer, and workbench.files.action.showActiveFileInExplorer.
				id: WORKBENCH_ACTION_IDS.revealFileOverlayTabInExplorer,
				input: workbenchFileOverlayTabInput,
				title: fileOverlayMessages.revealActiveInExplorer,
			}),
		),
	];
}
