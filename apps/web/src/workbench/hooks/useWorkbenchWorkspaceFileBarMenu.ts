import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileBarMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileBarViewId } from '../../file-bar';
import type { FileWorkspaceSession } from '../../file-session';
import { WORKBENCH_ACTION_IDS } from '../actions/workbench-action-ids';
import type { WorkspaceFileBarMenu } from '../components/workbench-sidebar/types/workbench-sidebar-types';
import { showFileBarViewActionId } from '../utils/file-bar-row-menu';
import type { WorkbenchAuthorityNoticeView } from './useWorkbenchAuthorityNotice';

interface UseWorkbenchWorkspaceFileBarMenuOptions {
	readonly actionRuntime: ActionRuntime;
	/** The Workbench's own scope, where the Workbench's and the File Bar's Actions resolve. */
	readonly actionScope: ActionScope;
	/** The active Workspace, whose files the File Bar shows; null outside a Workspace. */
	readonly activeWorkspaceId: string | null;
	/** Whether this window offers the File Bar. */
	readonly available: boolean;
	/** The file session the shown File Bar holds; null while it is hidden or holds none. */
	readonly fileBarSession: FileWorkspaceSession | null;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
}

/** A reveal of another Workspace, waiting for it to become current and reach the File Bar. */
interface PendingReveal {
	/** The Workspace current as the item was chosen; becoming any other drops the reveal. */
	readonly from: string | null;
	readonly view: FileBarViewId;
	readonly workspaceId: string;
}

/**
 * Reveal in File Bar and View Changes in a Sidebar Workspace's menu, Orchbee's additions: each makes
 * the Workspace current without giving its terminal the keys, then shows the File Bar's Explorer or
 * Source Control with them as Show Explorer and Show Source Control do, over that Workspace's
 * directory. Absent where the File Bar cannot show, so a release offers neither.
 */
export function useWorkbenchWorkspaceFileBarMenu({
	actionRuntime,
	actionScope,
	activeWorkspaceId,
	available,
	fileBarSession,
	reportActionOutcome,
}: UseWorkbenchWorkspaceFileBarMenuOptions): WorkspaceFileBarMenu | undefined {
	const intl = useOrchbeeIntl();
	const pending = React.useRef<PendingReveal | null>(null);
	const showView = useMemoizedFn((view: FileBarViewId) => {
		reportActionOutcome('context-menu', () =>
			actionRuntime.execute(showFileBarViewActionId(view), undefined, {
				scope: actionScope,
				source: 'context-menu',
			}),
		);
	});
	const reveal = useMemoizedFn((workspaceId: string, view: FileBarViewId) => {
		if (workspaceId === activeWorkspaceId) {
			pending.current = null;
			showView(view);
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
		showView(request.view);
	}, [activeWorkspaceId, fileBarSession, showView]);
	const revealLabel = intl.formatMessage(fileBarMessages.workspaceRevealInFileBar);
	const viewChangesLabel = intl.formatMessage(fileBarMessages.workspaceViewChanges);
	return React.useMemo(
		() =>
			available
				? {
						entries: (workspaceId) => [
							{
								icon: 'files',
								id: 'reveal-in-file-bar',
								kind: 'command',
								label: revealLabel,
								onSelect: () => reveal(workspaceId, 'explorer'),
							},
							{
								icon: 'source-control',
								id: 'view-changes',
								kind: 'command',
								label: viewChangesLabel,
								onSelect: () => reveal(workspaceId, 'source-control'),
							},
						],
					}
				: undefined,
		[available, reveal, revealLabel, viewChangesLabel],
	);
}
