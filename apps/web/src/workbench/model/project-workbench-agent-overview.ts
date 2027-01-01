import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import { listWorkspaceAreaContexts, type WorkbenchWorkspace } from '../../project-workspace';
import {
	collectPanelLeaves,
	getTerminalDisplayTitle,
	panelTerminal,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type {
	WorkbenchAgentObservation,
	WorkbenchAgentSnapshot,
	WorkbenchAgentState,
} from '../types/workbench-agent-observation';
import type { WorkbenchAgentTitleSource } from './resolveWorkbenchAgentTitle';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

type WorkbenchAgentTerminalPosition =
	| { readonly kind: 'primary' }
	| { readonly kind: 'child'; readonly position: number };

/** Where a terminal Presentation sits in its Workspace, in a docked Area of Tabs or the floating one. */
export interface WorkbenchAgentDestination {
	/** The folder the terminal's shell last said it is in; null until it says one. */
	readonly currentDirectory: string | null;
	readonly panelId: string;
	/** The name a person gave its Panel; null without one. */
	readonly panelName: string | null;
	readonly panelPosition: number;
	readonly presentationId: TerminalPresentationId;
	readonly projectId: string | null;
	/** Whether its Tab holds nothing else, so that the Tab's title names this terminal. */
	readonly soleInTab: boolean;
	readonly tabId: string;
	readonly tabTitle: string;
	readonly terminalContextId: string;
	/** The terminal's names that an Agent row's title comes from. */
	readonly terminalNames: WorkbenchAgentTitleSource;
	readonly terminalPosition: WorkbenchAgentTerminalPosition;
	/** The terminal's name by the Tab's terminal-title function, as a terminal without an Agent is named. */
	readonly terminalTitle: string;
	readonly workspaceId: string;
	readonly workspaceName: string;
}

export interface WorkbenchAgentRowOverview {
	readonly destination: WorkbenchAgentDestination;
	readonly observation: WorkbenchAgentObservation;
}

/** One Panel that holds an Agent: its main terminal, then the child terminals that run Agents. */
export interface WorkbenchAgentPanelOverview {
	/** The main terminal, with its Agent's observation while it runs one. */
	readonly main: {
		readonly destination: WorkbenchAgentDestination;
		readonly observation: WorkbenchAgentObservation | null;
	};
	/** The child terminals that run Agents, in canonical order. */
	readonly subs: readonly WorkbenchAgentRowOverview[];
	/** The same sub-Agents most urgent first and otherwise in canonical order, as a status line lists them. */
	readonly subsByUrgency: readonly WorkbenchAgentRowOverview[];
}

export interface WorkbenchWorkspaceAgentOverview {
	/** Distinct Agent labels in row order. */
	readonly agents: readonly string[];
	/** The Panels that hold an Agent, in canonical Area, Tab and Panel order. */
	readonly panels: readonly WorkbenchAgentPanelOverview[];
	readonly projectId: string | null;
	/** Every Agent, main and sub, in canonical order. */
	readonly rows: readonly WorkbenchAgentRowOverview[];
	readonly state: WorkbenchAgentState;
	readonly workspaceId: string;
	readonly workspaceName: string;
}

export interface WorkbenchAgentNavigationInput {
	/**
	 * The terminal incarnation a notification announced. A Presentation rebound to another terminal
	 * is then no longer the destination, and nothing else replaces it.
	 */
	readonly binding?: string;
	readonly presentationId: TerminalPresentationId;
	/**
	 * A main terminal that runs no Agent, which its main Agent row opens as it is: the destination is
	 * then the terminal itself, whatever runs in it.
	 */
	readonly terminal?: true | undefined;
	readonly workspaceId: string;
}

/** Receives Agent navigation from outside the Workbench, such as the Desktop tray. */
export type WorkbenchAgentNavigationSubscription = (
	navigate: (input: WorkbenchAgentNavigationInput) => void,
) => () => void;

/** The TUI's order: what waits on the person first, then outcomes, then activity. */
const STATE_URGENCY: Readonly<Record<WorkbenchAgentState, number>> = {
	blocked: 5,
	error: 4,
	done: 3,
	working: 2,
	opening: 2,
	idle: 1,
	unknown: 0,
};

/** How urgent a state is, higher first, as status lines order their glyphs. */
export function workbenchAgentStateUrgency(state: WorkbenchAgentState): number {
	return STATE_URGENCY[state];
}

export function mostUrgentWorkbenchAgentState(
	states: Iterable<WorkbenchAgentState>,
): WorkbenchAgentState | null {
	let urgent: WorkbenchAgentState | null = null;
	for (const state of states) {
		if (urgent === null || STATE_URGENCY[state] > STATE_URGENCY[urgent]) urgent = state;
	}
	return urgent;
}

/** Most urgent first; `sort` is stable, so equally urgent rows keep their canonical order. */
function byUrgency(rows: readonly WorkbenchAgentRowOverview[]): WorkbenchAgentRowOverview[] {
	return [...rows].sort(
		(left, right) => STATE_URGENCY[right.observation.state] - STATE_URGENCY[left.observation.state],
	);
}

/**
 * Each Workspace's Panels that hold an Agent, by Area, Tab and Panel, each with its main terminal and
 * the child terminals that run Agents, as the Sidebar lists main Agent rows and their sub-Agents.
 */
export function projectWorkbenchAgentOverview(
	snapshot: WorkbenchAgentSnapshot,
	runtime: WorkbenchProjectWorkspaceRuntime,
): readonly WorkbenchWorkspaceAgentOverview[] {
	const workspaces: WorkbenchWorkspaceAgentOverview[] = [];
	for (const workspace of runtime.getSnapshot().workspaces) {
		const grouped: {
			main: WorkbenchAgentPanelOverview['main'];
			subs: WorkbenchAgentRowOverview[];
		}[] = [];
		for (const destination of collectWorkspaceDestinations(runtime, workspace)) {
			const observation = snapshot.presentations.get(destination.presentationId) ?? null;
			if (destination.terminalPosition.kind === 'primary') {
				grouped.push({ main: { destination, observation }, subs: [] });
			} else if (observation !== null) {
				grouped.at(-1)?.subs.push({ destination, observation });
			}
		}
		const panels = grouped
			.filter((panel) => panel.main.observation !== null || panel.subs.length > 0)
			.map(
				(panel): WorkbenchAgentPanelOverview => ({
					...panel,
					subsByUrgency: byUrgency(panel.subs),
				}),
			);
		const rows = panels.flatMap((panel) => [
			...(panel.main.observation === null
				? []
				: [{ destination: panel.main.destination, observation: panel.main.observation }]),
			...panel.subs,
		]);
		const state = mostUrgentWorkbenchAgentState(rows.map((row) => row.observation.state));
		if (state === null) continue;
		workspaces.push({
			agents: [...new Set(rows.map((row) => row.observation.agent))],
			panels,
			projectId: workspace.projectId,
			rows,
			state,
			workspaceId: workspace.id,
			workspaceName: workspace.name,
		});
	}
	return workspaces;
}

/** The terminal an Agent row opens, while it still holds that Agent. */
export function resolveWorkbenchAgentNavigationTarget(
	input: WorkbenchAgentNavigationInput,
	snapshot: WorkbenchAgentSnapshot,
	runtime: WorkbenchProjectWorkspaceRuntime,
): WorkbenchAgentDestination | null {
	if (input.terminal !== true) {
		const observation = snapshot.presentations.get(input.presentationId);
		if (observation === undefined) return null;
		if (input.binding !== undefined && observation.binding !== input.binding) return null;
	}
	const workspace = runtime
		.getSnapshot()
		.workspaces.find((candidate) => candidate.id === input.workspaceId);
	if (workspace === undefined) return null;
	return (
		collectWorkspaceDestinations(runtime, workspace).find(
			(destination) => destination.presentationId === input.presentationId,
		) ?? null
	);
}

/** Every Panel, whether or not it holds an Agent, since a main Agent row's fold lasts while it exists. */
export function collectWorkbenchPanelIds(
	runtime: WorkbenchProjectWorkspaceRuntime,
): ReadonlySet<string> {
	const panelIds = new Set<string>();
	for (const workspace of runtime.getSnapshot().workspaces) {
		for (const destination of collectWorkspaceDestinations(runtime, workspace)) {
			panelIds.add(destination.panelId);
		}
	}
	return panelIds;
}

/**
 * Every terminal in the order the sidebar lists it: Projects in their order, each with its
 * Workspaces, then the Workspaces of no Project; within each, by Area, Tab and Panel, a Panel's
 * main terminal before its children.
 */
export function collectWorkbenchTerminalDestinations(
	runtime: WorkbenchProjectWorkspaceRuntime,
): WorkbenchAgentDestination[] {
	const { projects, workspaces } = runtime.getSnapshot();
	const rank = new Map(projects.map((project, index) => [project.id, index] as const));
	const rankOf = (workspace: WorkbenchWorkspace): number =>
		workspace.projectId === null
			? projects.length
			: (rank.get(workspace.projectId) ?? projects.length + 1);
	return workspaces
		.map((workspace, index) => ({ index, rank: rankOf(workspace), workspace }))
		.sort((left, right) => left.rank - right.rank || left.index - right.index)
		.flatMap(({ workspace }) => collectWorkspaceDestinations(runtime, workspace));
}

/** Where a Presentation sits, in whichever Workspace holds it. */
export function findWorkbenchAgentDestination(
	runtime: WorkbenchProjectWorkspaceRuntime,
	presentationId: string,
): WorkbenchAgentDestination | null {
	for (const workspace of runtime.getSnapshot().workspaces) {
		const destination = collectWorkspaceDestinations(runtime, workspace).find(
			(candidate) => candidate.presentationId === presentationId,
		);
		if (destination !== undefined) return destination;
	}
	return null;
}

/** A Workspace's terminals: its docked Areas' in the layout's order, then its floating window's. */
function collectWorkspaceDestinations(
	runtime: WorkbenchProjectWorkspaceRuntime,
	workspace: WorkbenchWorkspace,
): WorkbenchAgentDestination[] {
	return listWorkspaceAreaContexts(workspace).flatMap((terminalContextId) =>
		collectAreaDestinations(runtime, workspace, terminalContextId),
	);
}

function collectAreaDestinations(
	runtime: WorkbenchProjectWorkspaceRuntime,
	workspace: WorkbenchWorkspace,
	terminalContextId: string,
): WorkbenchAgentDestination[] {
	const context = runtime.getTerminalContext(terminalContextId);
	if (context === null) return [];
	const panelTabs = new Map(
		context.panelWorkspaceStore.getSnapshot().tabs.map((tab) => [tab.tabId, tab] as const),
	);
	const destinations: WorkbenchAgentDestination[] = [];
	for (const tab of context.tabModel.getSnapshot().tabs) {
		const panelTab = panelTabs.get(tab.id);
		if (panelTab === undefined) continue;
		const panels = collectPanelLeaves(panelTab.root);
		for (const [panelIndex, panel] of panels.entries()) {
			const content = panelTerminal(panel);
			if (content === null) continue;
			const location = {
				panelId: panel.id,
				panelName: content.primaryPresentation.customTitle ?? null,
				panelPosition: panelIndex + 1,
				projectId: workspace.projectId,
				tabId: tab.id,
				tabTitle: tab.title,
				terminalContextId,
				workspaceId: workspace.id,
				workspaceName: workspace.name,
			};
			const soleInTab = panels.length === 1 && content.childPresentations.length === 0;
			destinations.push({
				...location,
				currentDirectory: content.primaryPresentation.currentCwd,
				presentationId: content.primaryPresentation.presentationId,
				soleInTab,
				terminalNames: content.primaryPresentation,
				terminalPosition: { kind: 'primary' },
				terminalTitle: getTerminalDisplayTitle(content.primaryPresentation),
			});
			for (const [childIndex, child] of content.childPresentations.entries()) {
				destinations.push({
					...location,
					currentDirectory: child.currentCwd,
					presentationId: child.presentationId,
					soleInTab,
					terminalNames: child,
					terminalPosition: { kind: 'child', position: childIndex + 1 },
					terminalTitle: getTerminalDisplayTitle(child),
				});
			}
		}
	}
	return destinations;
}
