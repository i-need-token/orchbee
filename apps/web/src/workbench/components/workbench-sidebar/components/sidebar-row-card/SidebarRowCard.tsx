import type * as React from 'react';

import type { ListHoverTarget } from '../../../../../list-hover';
import type { ProjectWorkspaceState } from '../../../../../project-workspace';
import type { WorkbenchWorkspaceAgentOverviewView } from '../../../../types/workbench-agent-overview';
import type { WorkbenchSidebarRowEndChoice } from '../../../../types/workbench-sidebar-row-end';
import type { WorkbenchMachineMarks } from '../../../../types/workbench-other-machines';
import type { WorkbenchWorkspaceServices } from '../../../../types/workbench-processes-page';
import type { WorkbenchSidebarWorkspaceLocation } from '../../hooks/useWorkbenchSidebarWorkspaceLocations';
import type { WorkbenchProjectNavigationMessages } from '../../types/workbench-sidebar-types';
import { SidebarHoverCard } from '../../../sidebar-hover-card/SidebarHoverCard';
import { sidebarRowMachine } from '../../utils/sidebarRowMachine';
import { AgentCard } from './components/agent-card/AgentCard';
import { WorkspaceCard } from './components/workspace-card/WorkspaceCard';

/** A row the Sidebar shows a card beside. */
interface SidebarRowTarget extends ListHoverTarget {
	/** The Workspace's ID, or the terminal Presentation of an Agent's row. */
	readonly key: string;
	readonly level: 'agent' | 'workspace';
}

interface SidebarRowCardProps {
	readonly agentOverviews: readonly WorkbenchWorkspaceAgentOverviewView[];
	readonly listReference: React.RefObject<HTMLElement | null>;
	readonly locations: ReadonlyMap<string, WorkbenchSidebarWorkspaceLocation>;
	readonly machineMarks: WorkbenchMachineMarks | null;
	readonly messages: WorkbenchProjectNavigationMessages;
	readonly rowEnd: WorkbenchSidebarRowEndChoice;
	/** What names the services the terminals run; absent where the Session does not list them. */
	readonly services: WorkbenchWorkspaceServices | undefined;
	/** Writes a folder with the home folder shortened, where the host knows it. */
	readonly shortenFolder: ((folder: string) => string) | undefined;
	readonly state: ProjectWorkspaceState;
}

/** The controls in a row, which say what they do themselves; a row's own control covers the row. */
const ROW_CONTROLS = 'button:not([data-sidebar-nav])';

function rowTargetAt(list: HTMLElement, node: EventTarget | null): SidebarRowTarget | null {
	if (!(node instanceof Element) || node.closest(ROW_CONTROLS) !== null) return null;
	const element = node.closest('[data-agent-row], [data-workspace-row]');
	if (element === null || !list.contains(element)) return null;
	const workspaceId = element.getAttribute('data-workspace-row');
	const key = workspaceId ?? element.getAttribute('data-presentation-id');
	if (key === null) return null;
	return { element, key, kind: 'card', level: workspaceId === null ? 'agent' : 'workspace' };
}

/**
 * The one card of the Sidebar's list, beside the row the pointer rests on: what the row leaves out so
 * that the list stays easy to scan. It follows its row's facts while it shows.
 */
export function SidebarRowCard({
	agentOverviews,
	listReference,
	locations,
	machineMarks,
	messages,
	rowEnd,
	services,
	shortenFolder,
	state,
}: SidebarRowCardProps): React.ReactNode {
	const folderText = (folder: string | null): string | null =>
		folder === null ? null : (shortenFolder?.(folder) ?? folder);
	const agentCard = (presentationId: string): React.ReactNode => {
		for (const { mainRows, workspaceId } of agentOverviews) {
			for (const { main, subRows, subStatusLabel } of mainRows) {
				const isMain = main.presentationId === presentationId;
				const row = isMain ? main : subRows.find((sub) => sub.presentationId === presentationId);
				if (row === undefined) continue;
				return (
					<AgentCard
						folder={folderText(row.folder)}
						machine={sidebarRowMachine(machineMarks, [
							machineMarks?.agents[presentationId],
							machineMarks?.agents[main.presentationId],
							machineMarks?.workspaces[workspaceId],
						])}
						messages={messages}
						row={row}
						rowEnd={rowEnd}
						subStatusLabel={isMain ? subStatusLabel : null}
					/>
				);
			}
		}
		return null;
	};
	const workspaceCard = (workspaceId: string, close: () => void): React.ReactNode => {
		const workspace = state.workspaces.find(({ id }) => id === workspaceId);
		if (workspace === undefined) return null;
		const project = state.projects.find(({ id }) => id === workspace.projectId);
		const overview = agentOverviews.find((candidate) => candidate.workspaceId === workspaceId);
		return (
			<WorkspaceCard
				agentStatusLabel={overview?.foldedStatusLabel ?? null}
				close={close}
				location={locations.get(workspaceId)}
				machine={machineMarks?.workspaces[workspaceId] ?? null}
				projectName={project?.name ?? null}
				rowEnd={rowEnd}
				services={services}
				workspaceId={workspaceId}
				workspaceName={workspace.name}
			/>
		);
	};
	// A reading takes a moment to answer and stays open for one after its last reader. Begun as the
	// pointer comes to a row, it has the services by the time the card shows, which would grow with
	// them otherwise.
	const readServicesAhead = (): void => {
		services?.processes.ports({ others: false }).subscribe(() => undefined)();
	};
	const cardOf = ({ key, level }: SidebarRowTarget, close: () => void): React.ReactNode =>
		level === 'workspace' ? workspaceCard(key, close) : agentCard(key);
	return (
		<SidebarHoverCard
			cardOf={cardOf}
			column='[data-slot="workbench-sidebar"]'
			listReference={listReference}
			targetAt={rowTargetAt}
			onPoint={readServicesAhead}
		/>
	);
}
