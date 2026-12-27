import { type IntlShape, workbenchMessages } from '@orchbee/i18n';

import type { WorkbenchAgentConfirmation } from '../types/workbench-agent-confirmations';
import type {
	WorkbenchAgentNames,
	WorkbenchAgentState,
} from '../types/workbench-agent-observation';
import type {
	WorkbenchAgentStatusGlyphView,
	WorkbenchMainAgentRowView,
	WorkbenchProjectAgentsView,
	WorkbenchWorkspaceAgentOverviewView,
	WorkbenchWorkspaceAgentRowView,
	WorkbenchWorkspaceTerminalRowView,
} from '../types/workbench-agent-overview';
import { formatWorkbenchAgentLocation } from '../utils/formatWorkbenchAgentLocation';
import { formatWorkbenchAgentStatus } from '../utils/formatWorkbenchAgentStatus';
import {
	formatWorkbenchAgentGroupName,
	formatWorkbenchAgentName,
	resolveWorkbenchAgentRowName,
} from '../utils/workbench-agent-names';
import {
	mostUrgentWorkbenchAgentState,
	workbenchAgentStateUrgency,
	type WorkbenchAgentPanelOverview,
	type WorkbenchAgentRowOverview,
	type WorkbenchWorkspaceAgentOverview,
} from './project-workbench-agent-overview';

interface WorkbenchAgentOverviewViewInput {
	readonly agentNames: ReadonlyMap<string, WorkbenchAgentNames>;
	readonly confirmations: ReadonlyMap<string, WorkbenchAgentConfirmation>;
	/** The focused Panel's shown terminal in the open Workspace. */
	readonly currentPresentationId: string | null;
	readonly folds: WorkbenchAgentRowFolds;
	readonly intl: IntlShape;
	readonly overview: readonly WorkbenchWorkspaceAgentOverview[];
}

interface WorkbenchAgentOverviewViews {
	/** The Agents of each Project that has any, by its ID, and under null those in no Project. */
	readonly projects: ReadonlyMap<string | null, WorkbenchProjectAgentsView>;
	/** Each Agent's row, main or sub, by Presentation ID, for the places that stand for that row. */
	readonly rowsByPresentation: ReadonlyMap<string, WorkbenchWorkspaceAgentRowView>;
	readonly workspaces: readonly WorkbenchWorkspaceAgentOverviewView[];
}

/** Which Agent rows this Client shows folded. */
export interface WorkbenchAgentRowFolds {
	/** Workspaces whose Agent rows this Client folded away; every other shows them. */
	readonly foldedWorkspaceIds: ReadonlySet<string>;
	/** Panels whose main Agent row shows its sub-Agent rows. */
	readonly unfoldedPanelIds: ReadonlySet<string>;
}

/**
 * The states a row says the length of: how long the Agent has worked, has waited for the person, or
 * how long ago it finished or failed. An Agent at rest has nothing under way to time.
 */
const TIMED_STATES: ReadonlySet<WorkbenchAgentState> = new Set([
	'blocked',
	'done',
	'error',
	'working',
]);

/** The states the person is needed in; an Agent that works, rests or has finished needs nothing. */
const ASKING_STATES: ReadonlySet<WorkbenchAgentState> = new Set(['blocked', 'error']);

export const NO_WORKBENCH_AGENT_ROW_FOLDS: WorkbenchAgentRowFolds = {
	foldedWorkspaceIds: new Set(),
	unfoldedPanelIds: new Set(),
};

function sameSet(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
	return left.size === right.size && [...left].every((value) => right.has(value));
}

/**
 * The folds after the Workspaces and Panels changed. A Workspace's fold lasts while the Workspace
 * exists, through main Agent rows that come and go, and a main Agent row's unfold while its Panel
 * exists, through Panel moves and a folded Workspace. Returns `previous` itself when nothing
 * changed.
 */
export function reconcileWorkbenchAgentRowFolds(
	previous: WorkbenchAgentRowFolds,
	panelIds: ReadonlySet<string>,
	workspaceIds: ReadonlySet<string>,
): WorkbenchAgentRowFolds {
	const foldedWorkspaceIds = new Set(
		[...previous.foldedWorkspaceIds].filter((id) => workspaceIds.has(id)),
	);
	const unfoldedPanelIds = new Set(
		[...previous.unfoldedPanelIds].filter((panelId) => panelIds.has(panelId)),
	);
	if (
		sameSet(foldedWorkspaceIds, previous.foldedWorkspaceIds) &&
		sameSet(unfoldedPanelIds, previous.unfoldedPanelIds)
	) {
		return previous;
	}
	return { foldedWorkspaceIds, unfoldedPanelIds };
}

function toggled(values: ReadonlySet<string>, value: string): ReadonlySet<string> {
	const next = new Set(values);
	if (!next.delete(value)) next.add(value);
	return next;
}

/** Folds a Workspace's Agent rows while they show and unfolds them while they do not. */
export function toggleWorkbenchWorkspaceAgentFold(
	folds: WorkbenchAgentRowFolds,
	workspaceId: string,
): WorkbenchAgentRowFolds {
	return { ...folds, foldedWorkspaceIds: toggled(folds.foldedWorkspaceIds, workspaceId) };
}

export function toggleWorkbenchMainAgentRowFold(
	folds: WorkbenchAgentRowFolds,
	panelId: string,
): WorkbenchAgentRowFolds {
	return { ...folds, unfoldedPanelIds: toggled(folds.unfoldedPanelIds, panelId) };
}

/**
 * The Sidebar's rows for each Workspace with Agents: one main Agent row per Panel that holds an
 * Agent, its sub-Agents beneath it, the status lines that stand in for folded rows, and which row
 * takes the current fill.
 */
export function buildWorkbenchAgentOverviewViews({
	agentNames,
	confirmations,
	currentPresentationId,
	folds,
	intl,
	overview,
}: WorkbenchAgentOverviewViewInput): WorkbenchAgentOverviewViews {
	const rowNames = ({ destination, observation }: WorkbenchAgentRowOverview) =>
		resolveWorkbenchAgentRowName(
			intl,
			destination.terminalNames,
			observation,
			agentNames.get(destination.presentationId),
		);
	// What a control that opens the Agent's terminal is named, its row or its folded glyph.
	const navigationLabel = ({ destination, observation }: WorkbenchAgentRowOverview) =>
		intl.formatMessage(workbenchMessages.workspaceAgentNavigationLabel, {
			location: formatWorkbenchAgentLocation(intl, destination),
			provider: formatWorkbenchAgentName(intl, observation.agent),
			status: formatWorkbenchAgentStatus(intl, observation.state).status,
		});
	const statesLabel = (states: readonly WorkbenchAgentState[]) =>
		intl.formatList(
			[...new Set(states)].map((state) => formatWorkbenchAgentStatus(intl, state).status),
			{ style: 'narrow', type: 'conjunction' },
		);
	const agentRow = (row: WorkbenchAgentRowOverview): WorkbenchWorkspaceAgentRowView => {
		const { destination, observation } = row;
		const { agentLabel, titleLabel } = rowNames(row);
		const status = formatWorkbenchAgentStatus(intl, observation.state);
		const confirmation = confirmations.get(destination.presentationId);
		return {
			accessibleLabel: navigationLabel(row),
			agentLabel,
			confirmation:
				confirmation === undefined
					? undefined
					: {
							agentTypeLabel: intl.formatMessage(workbenchMessages.agentConfirmationAgentType, {
								agent: formatWorkbenchAgentName(intl, confirmation.agent),
							}),
							choice: confirmation.choice,
						},
			current: destination.presentationId === currentPresentationId,
			finished: observation.state === 'done',
			folder: destination.currentDirectory,
			kind: 'agent',
			panelId: destination.panelId,
			presentationId: destination.presentationId,
			primary: destination.terminalPosition.kind === 'primary',
			providerId: observation.agent,
			since: TIMED_STATES.has(observation.state) ? (observation.displayStateSince ?? null) : null,
			status,
			tabId: destination.tabId,
			terminalContextId: destination.terminalContextId,
			titleLabel,
		};
	};
	const statusGlyph = (view: WorkbenchWorkspaceAgentRowView): WorkbenchAgentStatusGlyphView => ({
		current: view.current,
		kind: 'agent',
		presentationId: view.presentationId,
		shape: view.status.shape,
		tone: view.status.tone,
	});
	const mainAgentRow = (panel: WorkbenchAgentPanelOverview): WorkbenchMainAgentRowView => {
		const { destination, observation } = panel.main;
		let main: WorkbenchWorkspaceAgentRowView | WorkbenchWorkspaceTerminalRowView;
		let mainGlyph: WorkbenchMainAgentRowView['mainGlyph'];
		if (observation === null) {
			const terminal: WorkbenchWorkspaceTerminalRowView = {
				accessibleLabel: intl.formatMessage(workbenchMessages.workspaceTerminalNavigationLabel, {
					location: formatWorkbenchAgentLocation(intl, destination),
					terminal: destination.terminalTitle,
				}),
				current: destination.presentationId === currentPresentationId,
				folder: destination.currentDirectory,
				kind: 'terminal',
				panelId: destination.panelId,
				presentationId: destination.presentationId,
				tabId: destination.tabId,
				terminalContextId: destination.terminalContextId,
				title: destination.terminalTitle,
			};
			main = terminal;
			mainGlyph = {
				current: terminal.current,
				kind: 'terminal',
				presentationId: terminal.presentationId,
			};
		} else {
			const agent = agentRow({ destination, observation });
			main = agent;
			mainGlyph = statusGlyph(agent);
		}
		const subRows = panel.subs.map(agentRow);
		const subViews = new Map(subRows.map((view) => [view.presentationId, view]));
		const subGlyphs = panel.subsByUrgency.flatMap((sub) => {
			const view = subViews.get(sub.destination.presentationId);
			return view === undefined ? [] : [statusGlyph(view)];
		});
		const name = main.kind === 'terminal' ? main.title : agentName(main);
		const expanded = subRows.length > 0 && folds.unfoldedPanelIds.has(destination.panelId);
		const folded = subRows.length > 0 && !expanded;
		const subStatusLabel =
			subRows.length === 0
				? null
				: statesLabel(panel.subsByUrgency.map((sub) => sub.observation.state));
		const summary =
			folded && subStatusLabel !== null
				? intl.formatMessage(workbenchMessages.workspaceSubAgentSummary, {
						count: subRows.length,
						states: subStatusLabel,
					})
				: null;
		return {
			accessibleLabel:
				summary === null ? main.accessibleLabel : `${main.accessibleLabel}. ${summary}`,
			current: main.current || (folded && subRows.some((sub) => sub.current)),
			expanded,
			foldLabel: intl.formatMessage(workbenchMessages.workspaceSubAgentsFold, {
				agent: name,
				count: subRows.length,
			}),
			main,
			mainGlyph,
			panelId: destination.panelId,
			subGlyphs,
			subRows,
			subStatusLabel,
			unfoldLabel: intl.formatMessage(workbenchMessages.workspaceSubAgentsUnfold, {
				agent: name,
				count: subRows.length,
			}),
		};
	};
	const workspaces = overview.map((workspace): WorkbenchWorkspaceAgentOverviewView => {
		const count = workspace.rows.length;
		const expanded = !folds.foldedWorkspaceIds.has(workspace.workspaceId);
		const mainRows = workspace.panels.map(mainAgentRow);
		const currentRowShown =
			expanded &&
			mainRows.some(
				(row) => row.current || (row.expanded && row.subRows.some((sub) => sub.current)),
			);
		return {
			agentLabel: formatWorkbenchAgentGroupName(intl, workspace.agents),
			collapseLabel: intl.formatMessage(workbenchMessages.workspaceAgentCollapse, {
				count,
				workspace: workspace.workspaceName,
			}),
			countLabel: intl.formatMessage(workbenchMessages.workspaceAgentCount, { count }),
			currentRowShown,
			expandLabel: intl.formatMessage(workbenchMessages.workspaceAgentExpand, {
				count,
				workspace: workspace.workspaceName,
			}),
			expanded,
			foldedStatusLabel: statesLabel(byUrgency(workspace.rows.map((row) => row.observation.state))),
			mainRows,
			projectId: workspace.projectId,
			status: formatWorkbenchAgentStatus(intl, workspace.state),
			workspaceId: workspace.workspaceId,
		};
	});
	const rowsByPresentation = new Map(
		workspaces
			.flatMap((workspace) => workspace.mainRows)
			.flatMap((row) => (row.main.kind === 'agent' ? [row.main, ...row.subRows] : row.subRows))
			.map((row) => [row.presentationId, row] as const),
	);
	const states = new Map<string | null, WorkbenchAgentState[]>();
	for (const { projectId, rows } of overview) {
		const gathered = states.get(projectId) ?? [];
		gathered.push(...rows.map((row) => row.observation.state));
		states.set(projectId, gathered);
	}
	const projects = new Map(
		[...states].map(([projectId, gathered]): [string | null, WorkbenchProjectAgentsView] => {
			const urgent = mostUrgentWorkbenchAgentState(gathered);
			return [
				projectId,
				{
					asking:
						urgent !== null && ASKING_STATES.has(urgent)
							? formatWorkbenchAgentStatus(intl, urgent)
							: null,
					statesLabel: statesLabel(byUrgency(gathered)),
				},
			];
		}),
	);
	return { projects, rowsByPresentation, workspaces };
}

function byUrgency(states: readonly WorkbenchAgentState[]): readonly WorkbenchAgentState[] {
	return [...states].sort(
		(left, right) => workbenchAgentStateUrgency(right) - workbenchAgentStateUrgency(left),
	);
}

/** What a fold names an Agent by: its title, or the Agent's own name while it has none. */
function agentName(row: WorkbenchWorkspaceAgentRowView): string {
	return row.titleLabel === '' ? row.agentLabel : row.titleLabel;
}
