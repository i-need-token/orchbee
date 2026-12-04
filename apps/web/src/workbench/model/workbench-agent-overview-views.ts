import { agentObservationMessages, type IntlShape, workbenchMessages } from '@orchbee/i18n';

import type { WorkbenchAgentConfirmation } from '../types/workbench-agent-confirmations';
import type {
	WorkbenchAgentNames,
	WorkbenchAgentState,
} from '../types/workbench-agent-observation';
import type {
	WorkbenchAgentStatusGlyphView,
	WorkbenchMainAgentRowView,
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
	workbenchAgentStateUrgency,
	type WorkbenchAgentPanelOverview,
	type WorkbenchAgentRowOverview,
	type WorkbenchWorkspaceAgentOverview,
} from './project-workbench-agent-overview';
import { WORKBENCH_AGENT_CONFIRMATION_WAITS } from './workbench-agent-confirmation-news';

interface WorkbenchAgentOverviewViewInput {
	readonly agentNames: ReadonlyMap<string, WorkbenchAgentNames>;
	readonly confirmations: ReadonlyMap<string, WorkbenchAgentConfirmation>;
	/** The focused Panel's shown terminal in the open Workspace. */
	readonly currentPresentationId: string | null;
	readonly folds: WorkbenchAgentRowFolds;
	readonly intl: IntlShape;
	readonly overview: readonly WorkbenchWorkspaceAgentOverview[];
	readonly unread: ReadonlySet<string>;
}

interface WorkbenchAgentOverviewViews {
	/** Each Agent's row, main or sub, by Presentation ID, for the places that stand for that row. */
	readonly rowsByPresentation: ReadonlyMap<string, WorkbenchWorkspaceAgentRowView>;
	readonly workspaces: readonly WorkbenchWorkspaceAgentOverviewView[];
}

/** Which Agent rows this Client shows folded. */
export interface WorkbenchAgentRowFolds {
	/** Workspaces whose Agent rows this Client folded away. */
	readonly foldedWorkspaceIds: ReadonlySet<string>;
	/** Workspaces whose Agent rows this Client unfolded. */
	readonly unfoldedWorkspaceIds: ReadonlySet<string>;
	/** Panels whose main Agent row shows its sub-Agent rows. */
	readonly unfoldedPanelIds: ReadonlySet<string>;
}

export const NO_WORKBENCH_AGENT_ROW_FOLDS: WorkbenchAgentRowFolds = {
	foldedWorkspaceIds: new Set(),
	unfoldedPanelIds: new Set(),
	unfoldedWorkspaceIds: new Set(),
};

/** What a Workspace's fold follows in its overview: its main Agent rows, one per Panel. */
interface WorkbenchAgentRowFoldWorkspace {
	readonly panels: readonly unknown[];
	readonly workspaceId: string;
}

/**
 * Whether a Workspace shows its Agent rows: as this Client last chose, else folded while it has
 * exactly one main Agent row, which the Workspace row then stands for, and open with more.
 */
function workspaceAgentsExpanded(
	folds: WorkbenchAgentRowFolds,
	workspace: WorkbenchAgentRowFoldWorkspace,
): boolean {
	if (folds.unfoldedWorkspaceIds.has(workspace.workspaceId)) return true;
	if (folds.foldedWorkspaceIds.has(workspace.workspaceId)) return false;
	return workspace.panels.length !== 1;
}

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
	const unfoldedWorkspaceIds = new Set(
		[...previous.unfoldedWorkspaceIds].filter((id) => workspaceIds.has(id)),
	);
	const unfoldedPanelIds = new Set(
		[...previous.unfoldedPanelIds].filter((panelId) => panelIds.has(panelId)),
	);
	if (
		sameSet(foldedWorkspaceIds, previous.foldedWorkspaceIds) &&
		sameSet(unfoldedWorkspaceIds, previous.unfoldedWorkspaceIds) &&
		sameSet(unfoldedPanelIds, previous.unfoldedPanelIds)
	) {
		return previous;
	}
	return { foldedWorkspaceIds, unfoldedPanelIds, unfoldedWorkspaceIds };
}

function toggled(values: ReadonlySet<string>, value: string): ReadonlySet<string> {
	const next = new Set(values);
	if (!next.delete(value)) next.add(value);
	return next;
}

/** Folds a Workspace's Agent rows while they show and unfolds them while they do not. */
export function toggleWorkbenchWorkspaceAgentFold(
	folds: WorkbenchAgentRowFolds,
	workspace: WorkbenchAgentRowFoldWorkspace,
): WorkbenchAgentRowFolds {
	const { workspaceId } = workspace;
	const foldedWorkspaceIds = new Set(folds.foldedWorkspaceIds);
	const unfoldedWorkspaceIds = new Set(folds.unfoldedWorkspaceIds);
	if (workspaceAgentsExpanded(folds, workspace)) {
		unfoldedWorkspaceIds.delete(workspaceId);
		foldedWorkspaceIds.add(workspaceId);
	} else {
		foldedWorkspaceIds.delete(workspaceId);
		unfoldedWorkspaceIds.add(workspaceId);
	}
	return { ...folds, foldedWorkspaceIds, unfoldedWorkspaceIds };
}

export function toggleWorkbenchMainAgentRowFold(
	folds: WorkbenchAgentRowFolds,
	panelId: string,
): WorkbenchAgentRowFolds {
	return { ...folds, unfoldedPanelIds: toggled(folds.unfoldedPanelIds, panelId) };
}

/**
 * The Sidebar's rows for each Workspace with Agents: one main Agent row per Panel that holds an
 * Agent, its sub-Agents beneath it, the status lines that stand in for folded rows, simple mode for
 * a folded Workspace with exactly one main Agent row, and which row takes the current fill.
 */
export function buildWorkbenchAgentOverviewViews({
	agentNames,
	confirmations,
	currentPresentationId,
	folds,
	intl,
	overview,
	unread,
}: WorkbenchAgentOverviewViewInput): WorkbenchAgentOverviewViews {
	const unreadLabel = intl.formatMessage(agentObservationMessages.statusUnread);
	const unreadFor = (presentationId: string) =>
		unread.has(presentationId) ? unreadLabel : undefined;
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
			kind: 'agent',
			panelId: destination.panelId,
			presentationId: destination.presentationId,
			primary: destination.terminalPosition.kind === 'primary',
			providerId: observation.agent,
			status,
			statusReason:
				confirmation === undefined || confirmation.wait === null
					? undefined
					: intl.formatMessage(workbenchMessages.agentConfirmationWaitStatus, {
							reason: intl.formatMessage(WORKBENCH_AGENT_CONFIRMATION_WAITS[confirmation.wait]),
							status: status.status,
						}),
			tabId: destination.tabId,
			terminalContextId: destination.terminalContextId,
			titleLabel,
			unreadLabel: unreadFor(destination.presentationId),
		};
	};
	// A glyph that stands in for a row is named as that row is: its name, then its unread.
	const statusGlyph = (view: WorkbenchWorkspaceAgentRowView): WorkbenchAgentStatusGlyphView => ({
		accessibleLabel:
			view.unreadLabel === undefined
				? view.accessibleLabel
				: `${view.accessibleLabel} · ${view.unreadLabel}`,
		current: view.current,
		identity: view.titleLabel === '' ? view.agentLabel : `${view.titleLabel} · ${view.agentLabel}`,
		kind: 'agent',
		presentationId: view.presentationId,
		shape: view.status.shape,
		status: view.status.status,
		statusReason: view.statusReason,
		tone: view.status.tone,
	});
	const mainAgentRow = (
		panel: WorkbenchAgentPanelOverview,
		simple: boolean,
	): WorkbenchMainAgentRowView => {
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
				kind: 'terminal',
				panelId: destination.panelId,
				presentationId: destination.presentationId,
				tabId: destination.tabId,
				terminalContextId: destination.terminalContextId,
				title: destination.terminalTitle,
			};
			main = terminal;
			mainGlyph = {
				accessibleLabel: terminal.accessibleLabel,
				current: terminal.current,
				identity: terminal.title,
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
		const subUnread = subRows.some((sub) => sub.unreadLabel !== undefined);
		// In simple mode the Workspace row stands for this row, its sub-Agents folded into its status
		// line.
		const summed = simple ? subRows.length > 0 : folded;
		const mainLabel =
			main.kind === 'agent' && main.unreadLabel !== undefined
				? `${main.accessibleLabel} · ${main.unreadLabel}`
				: main.accessibleLabel;
		const summary = summed
			? intl.formatMessage(workbenchMessages.workspaceSubAgentSummary, {
					count: subRows.length,
					states: statesLabel(panel.subsByUrgency.map((sub) => sub.observation.state)),
				}) + (subUnread ? ` · ${unreadLabel}` : '')
			: null;
		return {
			accessibleLabel: summary === null ? mainLabel : `${mainLabel}. ${summary}`,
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
			subUnreadLabel: subUnread ? unreadLabel : undefined,
			unfoldLabel: intl.formatMessage(workbenchMessages.workspaceSubAgentsUnfold, {
				agent: name,
				count: subRows.length,
			}),
		};
	};
	const workspaces = overview.map((workspace): WorkbenchWorkspaceAgentOverviewView => {
		const count = workspace.rows.length;
		const expanded = workspaceAgentsExpanded(folds, workspace);
		const simple = !expanded && workspace.panels.length === 1;
		const mainRows = workspace.panels.map((panel) => mainAgentRow(panel, simple));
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
			foldedStatusLabel: statesLabel(
				workspace.rows
					.map((row) => row.observation.state)
					.sort(
						(left, right) => workbenchAgentStateUrgency(right) - workbenchAgentStateUrgency(left),
					),
			),
			mainRows,
			projectId: workspace.projectId,
			simple,
			status: formatWorkbenchAgentStatus(intl, workspace.state),
			unreadLabel: workspace.rows.some((row) => unread.has(row.destination.presentationId))
				? unreadLabel
				: undefined,
			workspaceId: workspace.workspaceId,
		};
	});
	const rowsByPresentation = new Map(
		workspaces
			.flatMap((workspace) => workspace.mainRows)
			.flatMap((row) => (row.main.kind === 'agent' ? [row.main, ...row.subRows] : row.subRows))
			.map((row) => [row.presentationId, row] as const),
	);
	return { rowsByPresentation, workspaces };
}

/** What a fold names an Agent by: its title, or the Agent's own name while it has none. */
function agentName(row: WorkbenchWorkspaceAgentRowView): string {
	return row.titleLabel === '' ? row.agentLabel : row.titleLabel;
}
