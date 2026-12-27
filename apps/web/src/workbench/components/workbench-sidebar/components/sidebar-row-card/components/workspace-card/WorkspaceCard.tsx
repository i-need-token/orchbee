import { sourceControlMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { WorkbenchWorkspaceMachineMark } from '../../../../../../types/workbench-other-machines';
import type { WorkbenchSidebarWorkspaceLocation } from '../../../../hooks/useWorkbenchSidebarWorkspaceLocations';
import { SidebarCardFrame } from '../../../../../sidebar-card-frame/SidebarCardFrame';
import { SidebarCardLine } from '../../../../../sidebar-card-line/SidebarCardLine';
import { CardMachine } from '../card-machine/CardMachine';
import { CardPath } from '../card-path/CardPath';
import styles from './WorkspaceCard.module.css';

interface WorkspaceCardProps {
	/** Its Agents' states in words, most urgent first; null without Agents. */
	readonly agentStatusLabel: string | null;
	readonly location: WorkbenchSidebarWorkspaceLocation | undefined;
	/** The machine it runs on where that is not this computer. */
	readonly machine: WorkbenchWorkspaceMachineMark | null;
	/** The Project it is in; null outside one. */
	readonly projectName: string | null;
	readonly workspaceName: string;
}

/** The card of a Workspace row. A line whose value is absent or zero is left out. */
export function WorkspaceCard({
	agentStatusLabel,
	location,
	machine,
	projectName,
	workspaceName,
}: WorkspaceCardProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { added = 0, branch = null, folder = null, removed = 0 } = location ?? {};
	// Counts read before the machine disconnected may be out of date, so the card shows none.
	const changed = (added > 0 || removed > 0) && machine?.disconnected !== true;
	return (
		<SidebarCardFrame
			title={location?.heldName ?? workspaceName}
			lines={
				<>
					{folder === null ? null : (
						<SidebarCardLine label={intl.formatMessage(workbenchMessages.sidebarCardFolder)}>
							<CardPath path={folder} />
						</SidebarCardLine>
					)}
					{machine === null ? null : (
						<SidebarCardLine label={intl.formatMessage(workbenchMessages.sidebarCardMachine)}>
							<CardMachine mark={machine} />
						</SidebarCardLine>
					)}
					{branch === null ? null : (
						<SidebarCardLine label={intl.formatMessage(workbenchMessages.sidebarCardBranch)}>
							<span className={styles['branch']}>
								<bdi>{branch}</bdi>
								{location?.divergenceLabel ? (
									<span className={styles['divergence']}>{location.divergenceLabel}</span>
								) : null}
							</span>
						</SidebarCardLine>
					)}
					{changed ? (
						<SidebarCardLine label={intl.formatMessage(sourceControlMessages.changes)}>
							<span className={styles['changes']}>
								{added > 0 ? <span className={styles['added']}>+{added}</span> : null}
								{removed > 0 ? <span className={styles['removed']}>−{removed}</span> : null}
							</span>
						</SidebarCardLine>
					) : null}
					{agentStatusLabel === null ? null : (
						<SidebarCardLine label={intl.formatMessage(workbenchMessages.sidebarCardAgents)}>
							{agentStatusLabel}
						</SidebarCardLine>
					)}
				</>
			}
		>
			{projectName === null ? null : <span className={styles['project']}>{projectName}</span>}
		</SidebarCardFrame>
	);
}
