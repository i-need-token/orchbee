import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileExplorerMessages, resolveOrchbeeLocale, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileError, FileWorkspaceSession } from '../../file-session';
import { readSetting, type UserSettingsControl } from '../../user-settings';
import { ExplorerTree, type ExplorerTreeState } from '../model/ExplorerTree';
import { ExplorerViewMemory } from '../model/ExplorerViewMemory';
import {
	type ExplorerExpansionStorage,
	readExplorerExpansion,
	writeExplorerExpansion,
} from '../model/explorer-expansion-storage';
import type { FileExplorerNotifications } from '../types/file-explorer-notifications';
import { readFailureReason } from '../utils/readFailureReason';

const LOADING: ExplorerTreeState = { kind: 'loading' };
/** Workspaces whose Explorer memory stays while the Explorer shows, least recently shown going. */
const REMEMBERED_WORKSPACES = 50;

function subscribeToNothing(): () => void {
	return () => undefined;
}

interface ExplorerTreeOptions {
	readonly notifications: FileExplorerNotifications;
	/** The active Workspace's file session; null while there is none to show. */
	readonly session: FileWorkspaceSession | null;
	/** The user's settings; without them each keeps its default. */
	readonly settings: UserSettingsControl | undefined;
	/** Where each Workspace's expanded folders are saved between runs; without it they are not. */
	readonly storage: ExplorerExpansionStorage | undefined;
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
 * The Explorer's tree over the session it is given. Another session or locale builds another tree,
 * and the one it replaces is disposed, releasing the folders it loaded; what each Workspace's
 * Explorer remembers stays for its next tree. A folder that could not be listed is reported once
 * while its notification shows, as VS Code shows one notification for repeats of the same message.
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
	React.useEffect(() => {
		if (session === null) return undefined;
		const { workspaceId } = session;
		const memory =
			memories.get(workspaceId) ??
			new ExplorerViewMemory({
				read: () => readExplorerExpansion(storage, workspaceId),
				write: (expanded) => writeExplorerExpansion(storage, workspaceId, expanded),
			});
		memories.delete(workspaceId);
		memories.set(workspaceId, memory);
		for (const remembered of memories.keys()) {
			if (memories.size <= REMEMBERED_WORKSPACES) break;
			memories.delete(remembered);
		}
		const built = new ExplorerTree({
			excludesGitIgnore: readExcludesGitIgnore(),
			locale,
			memory,
			reportUnreadable,
			session,
		});
		setTree(built);
		return () => {
			setTree(null);
			built.dispose();
		};
	}, [locale, memories, readExcludesGitIgnore, reportUnreadable, session, storage]);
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
