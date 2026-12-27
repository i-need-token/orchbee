import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import type { ListHoverTarget } from '../../../../../list-hover';
import type { WorkbenchProject, WorkbenchWorkspace } from '../../../../../project-workspace';
import type { WorkbenchProjectAgentsView } from '../../../../types/workbench-agent-overview';
import { SidebarCardFrame } from '../../../sidebar-card-frame/SidebarCardFrame';
import { SidebarCardLine } from '../../../sidebar-card-line/SidebarCardLine';
import { SidebarHoverCard } from '../../../sidebar-hover-card/SidebarHoverCard';

interface RailProjectTarget extends ListHoverTarget {
	/** The Project's ID. */
	readonly key: string;
}

interface RailProjectCardProps {
	readonly listReference: React.RefObject<HTMLElement | null>;
	readonly projectAgents: ReadonlyMap<string | null, WorkbenchProjectAgentsView>;
	readonly projects: readonly WorkbenchProject[];
	readonly workspaces: readonly WorkbenchWorkspace[];
}

function projectTargetAt(list: HTMLElement, node: EventTarget | null): RailProjectTarget | null {
	if (!(node instanceof Element)) return null;
	const element = node.closest('[data-rail-project]');
	const projectId = element?.getAttribute('data-rail-project') ?? null;
	return element === null || projectId === null || !list.contains(element)
		? null
		: { element, key: projectId, kind: 'card' };
}

/** The card beside a Project's tile, which shows only an icon: its name, and what is in it. */
export function RailProjectCard({
	listReference,
	projectAgents,
	projects,
	workspaces,
}: RailProjectCardProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const cardOf = ({ key: projectId }: RailProjectTarget): React.ReactNode => {
		const project = projects.find(({ id }) => id === projectId);
		if (project === undefined) return null;
		const agents = projectAgents.get(projectId);
		return (
			<SidebarCardFrame
				title={project.name}
				lines={
					<>
						<SidebarCardLine label={intl.formatMessage(workbenchMessages.sidebarCardWorkspaces)}>
							{intl.formatNumber(
								workspaces.filter((workspace) => workspace.projectId === projectId).length,
							)}
						</SidebarCardLine>
						{agents === undefined ? null : (
							<SidebarCardLine label={intl.formatMessage(workbenchMessages.sidebarCardAgents)}>
								{agents.statesLabel}
							</SidebarCardLine>
						)}
					</>
				}
			/>
		);
	};
	return (
		<SidebarHoverCard
			cardOf={cardOf}
			column='[data-slot="workbench-rail"]'
			listReference={listReference}
			targetAt={projectTargetAt}
		/>
	);
}
