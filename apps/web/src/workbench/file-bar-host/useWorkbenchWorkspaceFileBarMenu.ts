import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileBarMessages, gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileBarViewId } from '../../file-bar';
import type { FileWorkspaceSession } from '../../file-session';
import { GIT_GRAPH_ACTION_IDS, type OpenGitGraphInput } from '../../git-graph-actions';
import { WORKBENCH_ACTION_IDS } from '../actions/workbench-action-ids';
import type { WorkspaceFileBarMenu } from '../components/workbench-sidebar/types/workbench-sidebar-types';
import { showFileBarViewActionId } from './file-bar-row-menu';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';

interface UseWorkbenchWorkspaceFileBarMenuOptions {
	readonly actionRuntime: ActionRuntime;
	/** The Workbench's own scope, where the Workbench's and the File Bar's Actions resolve. */
	readonly actionScope: ActionScope;
	/** The active Workspace, whose files the File Bar shows; null outside a Workspace. */
	readonly activeWorkspaceId: string | null;
	/** The file session the shown File Bar holds; null while it is hidden or holds none. */
	readonly fileBarSession: FileWorkspaceSession | null;
	/** Whether the Session's Server draws Git graphs. */
	readonly graphs: boolean;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
}

/** What of a Workspace shows: a view of the File Bar, or its repository's graph. */
type Revealed = FileBarViewId | 'git-graph';

/** A reveal of another Workspace, waiting for it to become current and reach the File Bar. */
interface PendingReveal {
	/** The Workspace current as the item was chosen; becoming any other drops the reveal. */
	readonly from: string | null;
	readonly view: Revealed;
	readonly workspaceId: string;
}

/**
 * Reveal in File Bar, View Changes and Open Git Graph in a Sidebar Workspace's menu, Orchbee's
 * additions: each makes the Workspace current without giving its terminal the keys, then shows the
 * File Bar's Explorer or Source Control with them as Show Explorer and Show Source Control do, over
 * the files the File Bar shows there, or the graph of the Workspace's own repository, the one that
 * holds its directory, whichever terminal the File Bar follows. A Workspace outside Git has neither
 * changes nor a graph. Absent where the File Bar cannot show, so a release offers none.
 */
export function useWorkbenchWorkspaceFileBarMenu({
	actionRuntime,
	actionScope,
	activeWorkspaceId,
	fileBarSession,
	graphs,
	reportActionOutcome,
}: UseWorkbenchWorkspaceFileBarMenuOptions): WorkspaceFileBarMenu {
	const intl = useOrchbeeIntl();
	const pending = React.useRef<PendingReveal | null>(null);
	const showView = useMemoizedFn((workspaceId: string, view: Revealed) => {
		const options = { scope: actionScope, source: 'context-menu' } as const;
		// The row stands for its Workspace, so the graph is of the Workspace's own files.
		const ownFiles: OpenGitGraphInput = { terminal: null, workspaceId };
		reportActionOutcome('context-menu', () =>
			view === 'git-graph'
				? actionRuntime.execute(GIT_GRAPH_ACTION_IDS.open, ownFiles, options)
				: actionRuntime.execute(showFileBarViewActionId(view), undefined, options),
		);
	});
	const reveal = useMemoizedFn((workspaceId: string, view: Revealed) => {
		if (workspaceId === activeWorkspaceId) {
			pending.current = null;
			showView(workspaceId, view);
			return;
		}
		const request: PendingReveal = { from: activeWorkspaceId, view, workspaceId };
		pending.current = request;
		const activation = reportActionOutcome('context-menu', () =>
			actionRuntime.execute(
				WORKBENCH_ACTION_IDS.activateWorkspace,
				{ workspaceId },
				{ scope: actionScope, source: 'context-menu' },
			),
		);
		void activation.completion.then((result) => {
			if (result.kind !== 'completed' && result.kind !== 'unchanged' && pending.current === request)
				pending.current = null;
		});
	});
	// The view opens with the keys once the File Bar's views hold the Workspace's session: a view
	// focused over the last Workspace's tree would lose the keys as that tree goes, and the
	// terminal would take them. The views take a new session in their own Effects, which run before
	// this one in the commit that brings it.
	React.useEffect(() => {
		const request = pending.current;
		if (request === null) return;
		if (activeWorkspaceId !== request.workspaceId) {
			if (activeWorkspaceId !== request.from) pending.current = null;
			return;
		}
		if (fileBarSession !== null && fileBarSession.workspaceId !== request.workspaceId) return;
		pending.current = null;
		showView(request.workspaceId, request.view);
	}, [activeWorkspaceId, fileBarSession, showView]);
	const revealLabel = intl.formatMessage(fileBarMessages.workspaceRevealInFileBar);
	const viewChangesLabel = intl.formatMessage(fileBarMessages.workspaceViewChanges);
	const openGraphLabel = intl.formatMessage(gitGraphMessages.open);
	return React.useMemo(
		() => ({
			entries: (workspaceId, inGit) => [
				{
					icon: 'files',
					id: 'reveal-in-file-bar',
					kind: 'command',
					label: revealLabel,
					onSelect: () => reveal(workspaceId, 'explorer'),
				},
				...(inGit
					? ([
							{
								icon: 'source-control',
								id: 'view-changes',
								kind: 'command',
								label: viewChangesLabel,
								onSelect: () => reveal(workspaceId, 'source-control'),
							},
						] as const)
					: []),
				...(inGit && graphs
					? ([
							{
								icon: 'git-graph',
								id: 'open-git-graph',
								kind: 'command',
								label: openGraphLabel,
								onSelect: () => reveal(workspaceId, 'git-graph'),
							},
						] as const)
					: []),
			],
		}),
		[graphs, openGraphLabel, reveal, revealLabel, viewChangesLabel],
	);
}
