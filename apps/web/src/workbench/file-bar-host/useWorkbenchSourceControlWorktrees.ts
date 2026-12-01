import type { ActionExecution, ActionResult } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import { filePathKey, type FilePathRules } from '../../file-session';
import type { SourceControlNotifications, SourceControlWorktrees } from '../../source-control';
import type { WorkbenchWorktreeOpening } from '../actions/workbench-action-ids';
import type { WorkbenchView } from '../hooks/useWorkbench';
import { useWorkspaceCreationActivation } from '../hooks/useWorkspaceCreationActivation';
import { workbenchWorktreeFailureDescriptor } from '../model/workbench-worktree-failure';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchWorktreeFailureCause } from '../types/workbench-worktrees';

interface UseWorkbenchSourceControlWorktreesOptions {
	readonly notifications: SourceControlNotifications;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly view: Pick<
		WorkbenchView,
		'activateWorkspace' | 'projectWorkspaceState' | 'worktreeCommands'
	>;
}

/**
 * The Workbench's worktree Actions as Source Control's Worktrees commands run them, reading Git in
 * the repository the command is for; null where the authority does not reach Git. A worktree that
 * opens becomes where the person is, unless they have moved on meanwhile.
 */
export function useWorkbenchSourceControlWorktrees({
	notifications,
	projectWorkspaceRuntime,
	view,
}: UseWorkbenchSourceControlWorktreesOptions): SourceControlWorktrees | null {
	const intl = useOrchbeeIntl();
	const commands = view.worktreeCommands;
	const activateWorkspace = useMemoizedFn((id: string) => view.activateWorkspace(id, 'other'));
	const activation = useWorkspaceCreationActivation({
		activateWorkspace,
		projectWorkspaceState: view.projectWorkspaceState,
		subscribeNavigation: projectWorkspaceRuntime.subscribeNavigation,
	});
	const openInto = useMemoizedFn(
		async (start: () => ActionExecution<WorkbenchWorktreeOpening>): Promise<ActionResult<void>> => {
			const completeActivation = activation.begin();
			const result = await start().completion;
			if (result.kind !== 'completed' && result.kind !== 'unchanged') return result;
			if (result.value !== undefined) completeActivation(result.value.workspaceId);
			return { kind: 'completed' };
		},
	);
	/** The Workspace whose own folder this is. */
	const workspaceIn = useMemoizedFn((path: string, rules: FilePathRules): string | null => {
		const key = filePathKey(path, rules);
		const { workspaces } = projectWorkspaceRuntime.getSnapshot();
		return (
			workspaces.find(
				({ directory }) => directory !== null && filePathKey(directory.path, rules) === key,
			)?.id ?? null
		);
	});
	const refuse = useMemoizedFn((cause: WorkbenchWorktreeFailureCause): ActionResult<void> => {
		const message = intl.formatMessage(workbenchWorktreeFailureDescriptor('remove', cause));
		void notifications.notify({ message, severity: 'error' });
		return { failure: { code: cause }, kind: 'failed' };
	});
	return React.useMemo(() => {
		if (commands === undefined) return null;
		return {
			create: ({ repository, workspaceId }) =>
				openInto(() => commands.create({ directory: repository, workspaceId })),
			open: ({ path, repository, workspaceId }) =>
				openInto(() => commands.open({ directory: repository, path, workspaceId })),
			removable: (path, rules) => workspaceIn(path, rules) !== null,
			remove: async (path, rules) => {
				const workspaceId = workspaceIn(path, rules);
				if (workspaceId === null) return refuse('source-changed');
				const discovered = await commands.discover(workspaceId, path);
				const { stoppedRemoval } = discovered;
				// As from the Workspace's menu, a removal that stopped goes on in place of a new one.
				if (stoppedRemoval !== null) return commands.resume(stoppedRemoval).completion;
				if (discovered.kind === 'failed') {
					return refuse(
						discovered.reason === 'not-repository' ? 'not-repository' : 'listing-unavailable',
					);
				}
				const { removal } = discovered.discovery;
				if (removal === null) return refuse('source-changed');
				return commands.remove({ ...removal, directory: path, workspaceId }).completion;
			},
		} satisfies SourceControlWorktrees;
	}, [commands, openInto, refuse, workspaceIn]);
}
