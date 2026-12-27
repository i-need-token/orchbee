import { AnchoredHoverCard, type HoverCardAnchor } from '@orchbee/ui/components';
import * as React from 'react';

import type { ProjectWorkspaceState } from '../../../../../project-workspace';
import type { WorkbenchWorkspaceAgentOverviewView } from '../../../../types/workbench-agent-overview';
import type { WorkbenchMachineMarks } from '../../../../types/workbench-other-machines';
import type { WorkbenchSidebarWorkspaceLocation } from '../../hooks/useWorkbenchSidebarWorkspaceLocations';
import type { WorkbenchProjectNavigationMessages } from '../../types/workbench-sidebar-types';
import { AgentCard } from './components/agent-card/AgentCard';
import { WorkspaceCard } from './components/workspace-card/WorkspaceCard';
import { useSidebarRowHover, type SidebarRowTarget } from './hooks/useSidebarRowHover';
import { sidebarRowMachine } from './utils/sidebarRowMachine';

interface SidebarRowCardProps {
	readonly agentOverviews: readonly WorkbenchWorkspaceAgentOverviewView[];
	readonly listReference: React.RefObject<HTMLElement | null>;
	readonly locations: ReadonlyMap<string, WorkbenchSidebarWorkspaceLocation>;
	readonly machineMarks: WorkbenchMachineMarks | null;
	readonly messages: WorkbenchProjectNavigationMessages;
	/** Writes a folder with the home folder shortened, where the host knows it. */
	readonly shortenFolder: ((folder: string) => string) | undefined;
	readonly state: ProjectWorkspaceState;
}

/** How far below its anchor's top the shared card starts, in pixels, which the anchor takes back. */
const CARD_DROP = 4;

/** A card is beside the Sidebar, its top level with the row's. */
function anchorOf(row: Element): HoverCardAnchor {
	return {
		contextElement: row,
		getBoundingClientRect: () => {
			const { height, top } = row.getBoundingClientRect();
			const sidebar = row.closest('[data-slot="workbench-sidebar"]') ?? row;
			const { left, right, width } = sidebar.getBoundingClientRect();
			const y = top - CARD_DROP;
			return { bottom: y + height, height, left, right, top: y, width, x: left, y };
		},
	};
}

function readSide(row: Element): 'left' | 'right' {
	const direction = row.ownerDocument.defaultView?.getComputedStyle(row).direction;
	return direction === 'rtl' ? 'left' : 'right';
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
						subStatusLabel={isMain ? subStatusLabel : null}
					/>
				);
			}
		}
		return null;
	};
	const workspaceCard = (workspaceId: string): React.ReactNode => {
		const workspace = state.workspaces.find(({ id }) => id === workspaceId);
		if (workspace === undefined) return null;
		const project = state.projects.find(({ id }) => id === workspace.projectId);
		const overview = agentOverviews.find((candidate) => candidate.workspaceId === workspaceId);
		return (
			<WorkspaceCard
				agentStatusLabel={overview?.foldedStatusLabel ?? null}
				location={locations.get(workspaceId)}
				machine={machineMarks?.workspaces[workspaceId] ?? null}
				projectName={project?.name ?? null}
				workspaceName={workspace.name}
			/>
		);
	};
	const cardOf = ({ key, level }: SidebarRowTarget): React.ReactNode =>
		level === 'workspace' ? workspaceCard(key) : agentCard(key);
	const hover = useSidebarRowHover(listReference, cardOf);
	const view = React.useSyncExternalStore(hover.subscribe, hover.getSnapshot);
	const row = view?.target.element;
	const place = React.useMemo(
		() => (row === undefined ? null : { anchor: anchorOf(row), side: readSide(row) }),
		[row],
	);
	if (view === null || place === null) return null;
	return (
		<AnchoredHoverCard
			anchor={place.anchor}
			focused={false}
			kind='card'
			open={view.open}
			side={place.side}
			onClose={hover.dismiss}
			onPointerInside={hover.pointerInside}
		>
			{cardOf(view.target) ?? view.content}
		</AnchoredHoverCard>
	);
}
