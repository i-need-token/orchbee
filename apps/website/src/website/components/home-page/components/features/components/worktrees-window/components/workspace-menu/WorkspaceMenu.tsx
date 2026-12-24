import {
	agentStartMessages,
	fileBarMessages,
	gitGraphMessages,
	processesPageMessages,
	useOrchbeeIntl,
	workbenchMessages,
} from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { Codicon } from '../../../../../../../codicon/Codicon';
import { DesktopMenu } from '../../../../../../../desktop-menu/DesktopMenu';
import { WORKTREES } from '../../worktrees-story';

const { cue, track } = WORKTREES;

/** The menu of a Workspace that is a worktree, which ends with closing it and removing it. */
export function WorkspaceMenu(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<DesktopMenu
			cue={cue('choices', 'confirms')}
			items={[
				{ mark: <Codicon name='files' />, label: t(fileBarMessages.workspaceRevealInFileBar) },
				{ mark: <Codicon name='source-control' />, label: t(fileBarMessages.workspaceViewChanges) },
				{ mark: <Codicon name='git-graph' />, label: t(gitGraphMessages.open) },
				{ mark: <Codicon name='plug' />, label: t(processesPageMessages.openPage) },
				{
					parted: true,
					mark: <Codicon name='robot' />,
					label: t(agentStartMessages.title),
					leads: true,
				},
				{
					mark: <Codicon name='folder' />,
					label: t(workbenchMessages.workspaceMoveToProject),
					leads: true,
				},
				{ mark: <Codicon name='edit' />, label: t(workbenchMessages.workspaceMenuRename) },
				{
					mark: <Codicon name='git-branch' />,
					label: t(workbenchMessages.worktreeMenu),
					leads: true,
				},
				{
					parted: true,
					mark: <Codicon name='close' />,
					label: t(workbenchMessages.resourceClose),
					danger: true,
				},
				{
					mark: <Codicon name='trash' />,
					label: t(workbenchMessages.worktreeRemove),
					danger: true,
					active: track('off', [['chooses', 450], 'on']),
					place: 'remove-worktree',
				},
			]}
		/>
	);
}
