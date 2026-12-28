import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import type { ListHoverTarget } from '../../../../../list-hover';
import type { WorkbenchProject, WorkbenchWorkspace } from '../../../../../project-workspace';
import type { WorkbenchProjectAgentsView } from '../../../../types/workbench-agent-overview';
import { SidebarCardFrame } from '../../../sidebar-card-frame/SidebarCardFrame';
import { SidebarCardLine } from '../../../sidebar-card-line/SidebarCardLine';
import { SidebarHoverCard } from '../../../sidebar-hover-card/SidebarHoverCard';

interface RailProjectTarget extends ListHoverTarget {
	/** The Project's ID, or `RECENTS`. */
	readonly key: string;
}

interface RailProjectCardProps {
	readonly listReference: React.RefObject<HTMLElement | null>;
	readonly projectAgents: ReadonlyMap<string | null, WorkbenchProjectAgentsView>;
	readonly projects: readonly WorkbenchProject[];
	readonly workspaces: readonly WorkbenchWorkspace[];
}

/** The tile of the Workspaces in no Project, whose IDs never look so. */
const RECENTS = 'recents';

function projectTargetAt(list: HTMLElement, node: EventTarget | null): RailProjectTarget | null {
	if (!(node instanceof Element)) return null;
	const element = node.closest('[data-rail-project], [data-slot="workbench-rail-recents"]');
	return element === null || !list.contains(element)
		? null
		: { element, key: element.getAttribute('data-rail-project') ?? RECENTS, kind: 'card' };
}

/** The card beside a tile, which shows only an icon: the Project's name, and what is in it. */
export function RailProjectCard({
	listReference,
	projectAgents,
	projects,
	workspaces,
}: RailProjectCardProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const cardOf = ({ key }: RailProjectTarget): React.ReactNode => {
		const projectId = key === RECENTS ? null : key;
		const title =
			projectId === null
				? intl.formatMessage(workbenchMessages.railRecents)
				: projects.find(({ id }) => id === projectId)?.name;
		if (title === undefined) return null;
		const agents = projectAgents.get(projectId);
		return (
			<SidebarCardFrame
				title={title}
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
