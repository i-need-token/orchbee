import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileExplorerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileError } from '../../file-session';
import { readSetting, type UserSettingsControl } from '../../user-settings';
import type { ExplorerPlace } from '../model/ExplorerPlace';
import type { ExplorerTree, ExplorerTreeState } from '../model/ExplorerTree';
import type { FileExplorerNotifications } from '../types/file-explorer-notifications';
import { readFailureReason } from '../utils/readFailureReason';

const LOADING: ExplorerTreeState = { kind: 'loading' };

function subscribeToNothing(): () => void {
	return () => undefined;
}

interface ExplorerTreeOptions {
	readonly notifications: FileExplorerNotifications;
	/** The files shown; null while there are none to show. */
	readonly place: ExplorerPlace | null;
	/** The user's settings; without them each keeps its default. */
	readonly settings: UserSettingsControl | undefined;
}

interface ExplorerTreeView {
	/** Whether the tree shows a filtering find's items, which Refresh Explorer waits for. */
	readonly filtering: boolean;
	/** Whether a listing has run long enough for the progress bar to show. */
	readonly progress: boolean;
	readonly state: ExplorerTreeState;
	/** The place's tree; null without a place and before its first one is opened. */
	readonly tree: ExplorerTree | null;
}

/**
 * The tree of the files the Explorer shows, which follows them meanwhile. A place shown again shows
 * its tree at once as it was left, and lists it again behind that. A folder that could not be listed
 * is reported once while its notification shows, as VS Code shows one notification for repeats of
 * the same message.
 */
export function useExplorerTree({
	notifications,
	place,
	settings,
}: ExplorerTreeOptions): ExplorerTreeView {
	const intl = useOrchbeeIntl();
	const [shownReports] = React.useState(() => new Set<string>());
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
	const tree = React.useSyncExternalStore(
		place?.subscribe ?? subscribeToNothing,
		() => place?.tree ?? null,
	);
	// Before the browser paints, so that files first shown list in the frame they show in.
	React.useLayoutEffect(() => place?.show(reportUnreadable), [place, reportUnreadable]);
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
