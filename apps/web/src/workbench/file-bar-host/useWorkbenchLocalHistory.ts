import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type {
	FileOverlayOpenFile,
	FileOverlayStore,
	FileTabContents,
	FileTabSide,
} from '../../file-overlay';
import type { DesktopLocalFileHost, FileResource, FileSessionRegistry } from '../../file-session';
import {
	LocalHistoryCommands,
	registerLocalHistoryActions,
	type LocalHistoryNotifications,
	type LocalHistoryQuestions,
	type LocalHistoryQuickInput,
} from '../../file-timeline';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';

interface UseWorkbenchLocalHistoryOptions {
	readonly actionRuntime: ActionRuntime;
	readonly actionScope: ActionScope;
	/** The content behind a Workspace's tabs, once anything asked for it. */
	readonly contentsOf: (workspaceId: string, store: FileOverlayStore) => FileTabContents | null;
	/** This computer's file manager; null where it cannot show the machine's files. */
	readonly localFileHost: DesktopLocalFileHost | null;
	readonly notifications: LocalHistoryNotifications;
	readonly openFile: FileOverlayOpenFile;
	readonly questions: LocalHistoryQuestions;
	readonly quickInput: LocalHistoryQuickInput;
	/** The files a Workspace's overlay showed, the most recent first. */
	readonly recentFiles: (workspaceId: string) => readonly FileResource[];
	readonly sessions: FileSessionRegistry | null;
	/** The machine a Workspace's tabs of the files on a machine name: none for the Workspace's own. */
	readonly tabMachine: (workspaceId: string, machine: string) => string | undefined;
	readonly tabsOf: WorkbenchFileOverlayView['workspaceTabs'];
	readonly workspaceId: string | null;
}

/**
 * The window's commands on local history entries, which its timeline and its overlay share; their
 * Actions exist while the Session keeps local history.
 */
export function useWorkbenchLocalHistory({
	actionRuntime,
	actionScope,
	contentsOf,
	localFileHost,
	notifications,
	openFile,
	questions,
	quickInput,
	recentFiles,
	sessions,
	tabMachine,
	tabsOf,
	workspaceId,
}: UseWorkbenchLocalHistoryOptions): LocalHistoryCommands {
	const intl = useOrchbeeIntl();
	const readIntl = useMemoizedFn(() => intl);
	const readLocalFileHost = useMemoizedFn(() => localFileHost);
	const shownWorkspaceId = useMemoizedFn(() => workspaceId);
	const open = useMemoizedFn((...args: Parameters<FileOverlayOpenFile>) => openFile(...args));
	const closeEntries = useMemoizedFn(
		(id: string, resource: FileResource, entries: readonly string[]) => {
			const shows = (side: FileTabSide | null): boolean =>
				side?.kind === 'history' &&
				side.resource.key === resource.key &&
				entries.includes(side.entry);
			const { dispatch, store } = tabsOf(id);
			const ids = store.state
				.getState()
				.tabs.tabs.filter(
					({ input }) => input.kind === 'change' && (shows(input.left) || shows(input.right)),
				)
				.map((tab) => tab.id);
			if (ids.length > 0) dispatch({ target: { ids, kind: 'tabs' }, type: 'close-requested' });
		},
	);
	const reload = useMemoizedFn(
		async (id: string, machine: string, resource: FileResource): Promise<void> => {
			const contents = contentsOf(id, tabsOf(id).store);
			await contents?.fileDocument(resource.key, tabMachine(id, machine))?.revert();
		},
	);
	const commands = React.useMemo(
		() =>
			new LocalHistoryCommands({
				intl: readIntl,
				localFileHost: readLocalFileHost,
				notifications,
				openFile: open,
				questions,
				quickInput,
				recentFiles,
				scope: actionScope,
				tabs: { closeEntries, reload },
			}),
		[
			actionScope,
			closeEntries,
			notifications,
			open,
			questions,
			quickInput,
			readIntl,
			readLocalFileHost,
			recentFiles,
			reload,
		],
	);
	React.useEffect(() => {
		if (sessions === null || !sessions.capabilities.has('files-history')) return undefined;
		const registered = registerLocalHistoryActions(actionRuntime, actionScope, {
			commands,
			hold: (id, terminal) => sessions.hold(id, terminal),
			workspaceId: shownWorkspaceId,
		});
		return () => registered.dispose();
	}, [actionRuntime, actionScope, commands, sessions, shownWorkspaceId]);
	return commands;
}
