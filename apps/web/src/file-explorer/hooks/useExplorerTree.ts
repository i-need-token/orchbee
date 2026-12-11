import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileExplorerMessages, resolveOrchbeeLocale, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileError, FileRecordStorage, FileWorkspaceSession } from '../../file-session';
import { readSetting, type UserSettingsControl } from '../../user-settings';
import { ExplorerTree, type ExplorerTreeState } from '../model/ExplorerTree';
import { ExplorerViewMemory } from '../model/ExplorerViewMemory';
import { readExplorerExpansion, writeExplorerExpansion } from '../model/explorer-expansion-storage';
import type { FileExplorerNotifications } from '../types/file-explorer-notifications';
import { readFailureReason } from '../utils/readFailureReason';

const LOADING: ExplorerTreeState = { kind: 'loading' };
/** Workspaces whose Explorer memory stays while the Explorer shows, least recently shown going. */
const REMEMBERED_WORKSPACES = 50;
/**
 * Trees kept over the sessions the Explorer showed last in one Workspace, as many as the File Bar
 * keeps open, so that one shown again shows at once with what it loaded.
 */
const WARM_TREES = 4;

function subscribeToNothing(): () => void {
	return () => undefined;
}

/** The trees over the sessions of one Workspace the Explorer showed last, the shown one among them. */
class ExplorerWarmTrees {
	/** Least recently shown first. */
	readonly #trees = new Map<FileWorkspaceSession, ExplorerTree>();
	#workspaceId: string | null = null;

	/** The tree over `session`, which `build` makes where none is kept; another Workspace's go. */
	take(session: FileWorkspaceSession, build: () => ExplorerTree): ExplorerTree {
		if (session.workspaceId !== this.#workspaceId) this.clear();
		this.#workspaceId = session.workspaceId;
		const tree = this.#trees.get(session) ?? build();
		this.#trees.delete(session);
		this.#trees.set(session, tree);
		for (const [kept, left] of this.#trees) {
			if (this.#trees.size <= WARM_TREES) break;
			this.#trees.delete(kept);
			left.dispose();
		}
		return tree;
	}

	clear(): void {
		for (const tree of this.#trees.values()) tree.dispose();
		this.#trees.clear();
		this.#workspaceId = null;
	}
}

interface ExplorerTreeOptions {
	readonly notifications: FileExplorerNotifications;
	/** The active Workspace's file session; null while there is none to show. */
	readonly session: FileWorkspaceSession | null;
	/** The user's settings; without them each keeps its default. */
	readonly settings: UserSettingsControl | undefined;
	/** Where each Workspace's expanded folders are saved between runs; without it they are not. */
	readonly storage: FileRecordStorage | undefined;
}

interface ExplorerTreeView {
	/** Whether the tree shows a filtering find's items, which Refresh Explorer waits for. */
	readonly filtering: boolean;
	/** Whether a listing has run long enough for the progress bar to show. */
	readonly progress: boolean;
	readonly state: ExplorerTreeState;
	/** The tree over the session; null without a session and before the first one is built. */
	readonly tree: ExplorerTree | null;
}

/**
 * The Explorer's tree over the session it is given. Another session builds another tree, and those
 * over the Workspace's sessions it showed last stay with the folders they loaded, so switching back
 * to a terminal shows its tree at once; another Workspace or locale disposes them, releasing their
 * folders. What each Workspace's Explorer remembers stays for its next tree, and its terminals on its
 * machine share it, as a root move does. A folder that could not be listed is reported once while
 * its notification shows, as VS Code shows one notification for repeats of the same message.
 */
export function useExplorerTree({
	notifications,
	session,
	settings,
	storage,
}: ExplorerTreeOptions): ExplorerTreeView {
	const intl = useOrchbeeIntl();
	const locale = resolveOrchbeeLocale([intl.locale]);
	const [memories] = React.useState(() => new Map<string, ExplorerViewMemory>());
	const [trees] = React.useState(() => new ExplorerWarmTrees());
	const [shownReports] = React.useState(() => new Set<string>());
	const [tree, setTree] = React.useState<ExplorerTree | null>(null);
	const readExcludesGitIgnore = useMemoizedFn(() =>
		readSetting(settings?.getSnapshot().snapshot ?? null, 'explorer.exclude_git_ignore'),
	);
	const subscribeSettings = React.useMemo(
		() =>
			settings === undefined
				? subscribeToNothing
				: (listener: () => void) => settings.subscribe(listener),
		[settings],
	);
	const excludesGitIgnore = React.useSyncExternalStore(subscribeSettings, readExcludesGitIgnore);
	const reportUnreadable = useMemoizedFn((name: string, error: FileError) => {
		const message = intl.formatMessage(fileExplorerMessages.folderUnreadable, {
			name,
			reason: intl.formatMessage(readFailureReason(error)),
		});
		if (shownReports.has(message)) return;
		shownReports.add(message);
		void notifications.notify({ message, severity: 'error' }).finally(() => {
			shownReports.delete(message);
		});
	});
	React.useEffect(
		() => () => trees.clear(),
		[locale, readExcludesGitIgnore, reportUnreadable, storage, trees],
	);
	React.useEffect(() => {
		if (session === null) {
			trees.clear();
			return undefined;
		}
		const { machine, workspaceId } = session;
		// A terminal on another machine than its Workspace's files has paths of its own, which the
		// Explorer remembers for the run alone.
		const own = storage === undefined || storage.scopeOf(workspaceId).machine === machine;
		const memoryKey = `${workspaceId} ${machine}`;
		const memory =
			memories.get(memoryKey) ??
			new ExplorerViewMemory(
				own
					? {
							read: () => readExplorerExpansion(storage, workspaceId),
							write: (expanded) => writeExplorerExpansion(storage, workspaceId, expanded),
						}
					: null,
			);
		memories.delete(memoryKey);
		memories.set(memoryKey, memory);
		for (const remembered of memories.keys()) {
			if (memories.size <= REMEMBERED_WORKSPACES) break;
			memories.delete(remembered);
		}
		const built = trees.take(
			session,
			() =>
				new ExplorerTree({
					excludesGitIgnore: readExcludesGitIgnore(),
					locale,
					memory,
					reportUnreadable,
					session,
				}),
		);
		setTree(built);
		return () => setTree(null);
	}, [locale, memories, readExcludesGitIgnore, reportUnreadable, session, storage, trees]);
	React.useEffect(() => {
		tree?.setExcludesGitIgnore(excludesGitIgnore);
	}, [excludesGitIgnore, tree]);
	const state = React.useSyncExternalStore(
		tree === null ? subscribeToNothing : tree.subscribe,
		() => (tree === null ? LOADING : tree.state),
	);
	const progress = React.useSyncExternalStore(
		tree === null ? subscribeToNothing : tree.subscribe,
		() => tree?.progress === true,
	);
	const filtering = React.useSyncExternalStore(
		tree === null ? subscribeToNothing : tree.subscribe,
		() => tree?.filtering === true,
	);
	return { filtering, progress, state, tree };
}
