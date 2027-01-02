import { sourceControlMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { WorkbenchWorkspaceMachineMark } from '../../../../../../types/workbench-other-machines';
import type { WorkbenchWorkspaceServices } from '../../../../../../types/workbench-processes-page';
import type { WorkbenchSidebarRowEndChoice } from '../../../../../../types/workbench-sidebar-row-end';
import type { WorkbenchSidebarWorkspaceLocation } from '../../../../hooks/useWorkbenchSidebarWorkspaceLocations';
import { SidebarCardFrame } from '../../../../../sidebar-card-frame/SidebarCardFrame';
import { SidebarCardLine } from '../../../../../sidebar-card-line/SidebarCardLine';
import { CardMachine } from '../card-machine/CardMachine';
import { CardPath } from '../card-path/CardPath';
import { RowEndSwitch } from '../row-end-switch/RowEndSwitch';
import { CardServices } from './components/card-services/CardServices';
import styles from './WorkspaceCard.module.css';

interface WorkspaceCardProps {
	/** Its Agents' states in words, most urgent first; null without Agents. */
	readonly agentStatusLabel: string | null;
	/** Takes the card away, as a press on a service goes on to its page. */
	readonly close: () => void;
	readonly location: WorkbenchSidebarWorkspaceLocation | undefined;
	/** The machine it runs on where that is not this computer. */
	readonly machine: WorkbenchWorkspaceMachineMark | null;
	/** The Project it is in; null outside one. */
	readonly projectName: string | null;
	/** What the rows show at their end, whose Workspace part the card's eye chooses. */
	readonly rowEnd: WorkbenchSidebarRowEndChoice;
	/** What names the services its terminals run; absent where the Session does not list them. */
	readonly services: WorkbenchWorkspaceServices | undefined;
	readonly workspaceId: string;
	readonly workspaceName: string;
}

/**
 * The card of a Workspace row. A line whose value is absent or zero is left out. The machine ends with
 * the eye that has every Workspace row name its machine too.
 */
export function WorkspaceCard({
	agentStatusLabel,
	close,
	location,
	machine,
	projectName,
	rowEnd,
	services,
	workspaceId,
	workspaceName,
}: WorkspaceCardProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { added = 0, branch = null, folder = null, line = null, removed = 0 } = location ?? {};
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
						<SidebarCardLine
							end={<RowEndSwitch choice={rowEnd} part='workspaceMachine' />}
							label={intl.formatMessage(workbenchMessages.sidebarCardMachine)}
						>
							<CardMachine mark={machine} />
						</SidebarCardLine>
					)}
					{line?.kind === 'repositories' ? (
						<SidebarCardLine label={intl.formatMessage(workbenchMessages.sidebarCardRepositories)}>
							<bdi>{line.text}</bdi>
						</SidebarCardLine>
					) : null}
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
					{services === undefined ? null : (
						<CardServices close={close} services={services} workspaceId={workspaceId} />
					)}
				</>
			}
		>
			{projectName === null ? null : <span className={styles['project']}>{projectName}</span>}
		</SidebarCardFrame>
	);
}
