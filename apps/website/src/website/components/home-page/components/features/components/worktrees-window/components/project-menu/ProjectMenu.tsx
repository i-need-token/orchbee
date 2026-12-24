import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { Codicon } from '../../../../../../../codicon/Codicon';
import { DesktopMenu } from '../../../../../../../desktop-menu/DesktopMenu';
import { WORKTREES } from '../../worktrees-story';

const { cue, track } = WORKTREES;

/** The menu of a Project's +, whose Worktrees row opens the list of them, which leads with a new one. */
export function ProjectMenu(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	const folder = <Codicon name='folder' />;
	const branch = <Codicon name='git-branch' />;
	return (
		<DesktopMenu
			cue={cue('menu', 'asks')}
			items={[
				{ mark: <Codicon name='add' />, label: t(workbenchMessages.projectCreateWorkspace) },
				{ mark: folder, label: t(workbenchMessages.projectCreateWorkspaceAtDirectory) },
				{
					mark: branch,
					label: t(workbenchMessages.worktreeMenu),
					leads: true,
					active: track('off', [['leads', 350], 'on']),
					place: 'worktrees-menu',
					submenu: (
						<DesktopMenu
							field={t(workbenchMessages.worktreeSearch)}
							cue={cue('submenu', 'asks')}
							items={[
								{
									mark: branch,
									label: t(workbenchMessages.worktreeNew),
									active: true,
									place: 'new-worktree',
								},
								{
									heading: t(workbenchMessages.worktreeOpenExisting),
									parted: true,
									mark: branch,
									label: 'black-friday',
								},
								{ mark: branch, label: 'new-checkout' },
							]}
						/>
					),
				},
				{
					heading: t(workbenchMessages.projectFolders),
					parted: true,
					mark: folder,
					label: '~/code/shop',
				},
				{ mark: folder, label: '~/code/shop-theme' },
			]}
		/>
	);
}
