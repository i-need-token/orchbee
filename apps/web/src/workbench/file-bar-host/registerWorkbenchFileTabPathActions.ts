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

import { fileTabFile, type FileTab } from '../../file-overlay';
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

interface RegisterWorkbenchFileTabPathActionsOptions {
	readonly clipboard: Pick<Clipboard, 'writeText'>;
	/** Shows the Explorer with a file selected. */
	readonly revealInExplorer: (resource: FileResource) => void;
	readonly scope: ActionScope;
	readonly sessions: Pick<FileSessionRegistry, 'hold'>;
	/** The shown overlay's tab of this id, or its active one, now; undefined without such a tab. */
	readonly tabOf: (id: string | undefined) => FileTab | undefined;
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
 * Workspace's overlay: the one its menu is for, or the active one. The paths below the Workspace's
 * root, as it is when they run, are relative to it; a file outside it keeps its whole path and is not
 * in the Explorer, where VS Code reveals nothing either.
 */
export function registerWorkbenchFileTabPathActions({
	clipboard,
	revealInExplorer,
	scope,
	sessions,
	tabOf,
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
		input === undefined || input.workspaceId === workspaceId ? tabOf(input?.tabId) : undefined;
	const offered = (file: unknown): ActionAvailability => (file === null ? HIDDEN : ENABLED);
	/** The Workspace's root and path rules now; null once the execution or the wait for them ends. */
	const snapshot = async (signal: AbortSignal) => {
		const hold = sessions.hold(workspaceId);
		try {
			return await readFileSnapshot(hold.session, signal);
		} finally {
			hold.release();
		}
	};
	const copy = async (
		context: ActionExecutionContext,
		text: string,
	): Promise<ActionResult<void>> => {
		context.markCommitted();
		try {
			await clipboard.writeText(text);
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
						const file = namedFile(tab(input));
						return file === null ? SCOPE_CHANGED : copy(context, file.path);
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
						const file = namedFile(tab(input));
						if (file === null) return SCOPE_CHANGED;
						const read = await snapshot(context.signal);
						if (read === null) return ROOT_UNAVAILABLE;
						const { root, rules } = read;
						return copy(
							context,
							root.state === 'none' ? file.path : relativeFilePath(file.path, root.path, rules),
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
						const read = await snapshot(context.signal);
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
