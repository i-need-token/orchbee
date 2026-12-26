import type { ActionRuntime, UnboundActionInvocation } from '@orchbee/actions';
import { workbenchMessages, type IntlShape } from '@orchbee/i18n';

import type { ProjectWorkspaceState, WorkbenchWorkspace } from '../../../../project-workspace';
import { WORKBENCH_ACTION_IDS } from '../../../actions/workbench-action-ids';
import type {
	WorkbenchWorkspaceAgentOverviewView,
	WorkbenchWorkspaceAgentRowView,
} from '../../../types/workbench-agent-overview';
import type {
	WorkbenchMachinePlacement,
	WorkbenchOtherMachinesSnapshot,
} from '../../../types/workbench-other-machines';
import { workspaceIconView } from '../../../model/workbench-navigation-icon-views';
import type { WorkbenchNavigationIconChoices } from '../../../types/workbench-navigation-icons';
import type { WorkbenchWorkspaceLocation } from '../../../types/workbench-workspace-location';
import {
	workbenchFolderName,
	workbenchWorkspaceLineBesideName,
	workbenchWorkspaceLocationLine,
} from '../../../utils/workbench-workspace-location-line';
import type {
	WorkbenchSearchPlace,
	WorkbenchSearchPlaceActions,
	WorkbenchSearchResult,
	WorkbenchSearchWaiting,
} from './workbench-search-result';

/** What Search lists of the window's own places, read as the sidebar shows them. */
interface WorkbenchSearchPlacesSnapshot {
	/** Each Workspace's Agents, as the sidebar's overview holds them. */
	readonly agentOverviews: readonly WorkbenchWorkspaceAgentOverviewView[];
	/** What people chose for the icons of Workspaces; null where the Session keeps none. */
	readonly icons: WorkbenchNavigationIconChoices | null;
	readonly locations: ReadonlyMap<string, WorkbenchWorkspaceLocation>;
	/** Where remote nodes run, each level's machine; null where none does. */
	readonly machines: WorkbenchOtherMachinesSnapshot | null;
	readonly state: ProjectWorkspaceState;
}

interface ProjectWorkbenchSearchPlacesOptions {
	readonly actions: WorkbenchSearchPlaceActions;
	readonly intl: IntlShape;
	readonly runtime: Pick<ActionRuntime, 'prepareInvocation'>;
	readonly snapshot: WorkbenchSearchPlacesSnapshot;
}

/** A Workspace's identity among Search's results, by which a Workspace shown is noted as used. */
export function workbenchSearchWorkspaceResultId(workspaceId: string): string {
	return `workspace:${workspaceId}`;
}

/**
 * The window's Agents and Workspaces as results, each bound to the Action that goes there. Both list
 * in the sidebar's order, Workspaces of each Project and then Recents, an Agent where its Workspace
 * stands. An Agent says its state at its end, a Workspace that it is the current one, and what
 * stands on a machine that is not connected is grey and says so.
 */
export function projectWorkbenchSearchPlaces({
	actions,
	intl,
	runtime,
	snapshot,
}: ProjectWorkbenchSearchPlacesOptions): readonly WorkbenchSearchResult[] {
	const { agentOverviews, icons, locations, machines, state } = snapshot;
	const workspaces = sidebarOrder(state);
	const machineOf = machineReader(machines);
	const notConnected = intl.formatMessage(workbenchMessages.searchMachineNotConnected);
	const currentWord = intl.formatMessage(workbenchMessages.searchWorkspaceCurrent);
	const nameOf = (workspace: WorkbenchWorkspace): string =>
		locations.get(workspace.id)?.heldName ?? workspace.name;
	const prepare = (
		unbound: UnboundActionInvocation | null,
		input: unknown,
	): Pick<WorkbenchSearchResult, 'availability' | 'invocation'> | null => {
		const prepared = unbound === null ? null : runtime.prepareInvocation(unbound, input);
		return prepared === null
			? null
			: {
					availability: prepared.availability,
					invocation: { kind: 'ready', prepared: prepared.invocation },
				};
	};

	const overviewsById = new Map(agentOverviews.map((overview) => [overview.workspaceId, overview]));
	const agentResults = workspaces.flatMap((workspace) =>
		agentRows(overviewsById.get(workspace.id)).flatMap((row) => {
			const place = {
				kind: 'agent',
				presentationId: row.presentationId,
				workspaceId: workspace.id,
			} as const;
			const bound = prepare(actions.navigateAgent, {
				presentationId: row.presentationId,
				workspaceId: workspace.id,
			});
			if (bound === null) return [];
			const machine = machineOf(row.presentationId, workspace.id);
			const named = row.titleLabel !== '';
			const where =
				machine.name === null ? nameOf(workspace) : `${nameOf(workspace)} @${machine.name}`;
			return [
				{
					...bound,
					...placeFields('agents', `agent:${row.presentationId}`, place),
					aliases: named ? [row.agentLabel] : [],
					current: row.current,
					description: named ? `${row.agentLabel} · ${where}` : where,
					dimmed: machine.offline,
					end: { text: machine.offline ? notConnected : row.status.status, tone: 'muted' },
					icon: { kind: 'agent', status: { shape: row.status.shape, tone: row.status.tone } },
					label: named ? row.titleLabel : row.agentLabel,
					waiting: machine.offline ? undefined : waitingOf(row),
				} satisfies Omit<WorkbenchSearchResult, 'order'>,
			];
		}),
	);

	const { activeLocation } = state;
	const current = activeLocation.kind === 'workspace' ? activeLocation.workspaceId : null;
	const workspaceResults = workspaces.flatMap((workspace) => {
		const bound = prepare(actions.activateWorkspace, { workspaceId: workspace.id });
		if (bound === null) return [];
		const machine = machineOf(undefined, workspace.id);
		const name = nameOf(workspace);
		const location = locations.get(workspace.id);
		const line =
			location === undefined
				? null
				: workbenchWorkspaceLineBesideName(
						{
							folderName: location.folder === null ? null : workbenchFolderName(location.folder),
							line: workbenchWorkspaceLocationLine(location),
						},
						name,
					);
		const description = [line, machine.name === null ? null : `@${machine.name}`]
			.filter((part) => part !== null)
			.join(' ');
		const isCurrent = workspace.id === current;
		// A Workspace shows the icon the sidebar shows for it, and the folder where it has none.
		const icon = workspaceIconView(icons, workspace, name);
		let end: WorkbenchSearchResult['end'];
		if (isCurrent) end = { text: currentWord, tone: 'secondary' };
		else if (machine.offline) end = { text: notConnected, tone: 'muted' };
		return [
			{
				...bound,
				...placeFields('workspaces', workbenchSearchWorkspaceResultId(workspace.id), {
					kind: 'workspace',
					workspaceId: workspace.id,
				}),
				aliases: [],
				current: isCurrent,
				...(description === '' ? {} : { description }),
				dimmed: machine.offline,
				...(machine.offline && machine.name !== null ? { disconnectedMachine: machine.name } : {}),
				end,
				icon:
					icon === null ? { kind: 'product', name: 'folder' } : { kind: 'navigation', view: icon },
				label: name,
			} satisfies Omit<WorkbenchSearchResult, 'order'>,
		];
	});

	return [
		...agentResults.map((result, order) => ({ ...result, order })),
		...workspaceResults.map((result, order) => ({ ...result, order })),
	];
}

function placeFields(
	kind: 'agents' | 'workspaces',
	id: string,
	place: WorkbenchSearchPlace,
): Pick<
	WorkbenchSearchResult,
	'actionId' | 'groupId' | 'groupLabel' | 'groupOrder' | 'id' | 'kind' | 'place' | 'providerId'
> {
	return {
		actionId:
			kind === 'agents'
				? WORKBENCH_ACTION_IDS.navigateAgent
				: WORKBENCH_ACTION_IDS.activateWorkspace,
		groupId: kind,
		groupLabel: '',
		groupOrder: 0,
		id,
		kind,
		place,
		providerId: kind,
	};
}

/** The Workspaces as the sidebar lists them: each Project's in turn, then Recents. */
function sidebarOrder(state: ProjectWorkspaceState): readonly WorkbenchWorkspace[] {
	const projectPlaces = new Map(state.projects.map((project, index) => [project.id, index]));
	const placeOf = (workspace: WorkbenchWorkspace): number =>
		(workspace.projectId === null ? undefined : projectPlaces.get(workspace.projectId)) ??
		state.projects.length;
	return [...state.workspaces].sort((left, right) => placeOf(left) - placeOf(right));
}

/** A Workspace's Agents in the sidebar's order: each main terminal's, then its sub-Agents. */
function agentRows(
	overview: WorkbenchWorkspaceAgentOverviewView | undefined,
): readonly WorkbenchWorkspaceAgentRowView[] {
	return (overview?.mainRows ?? []).flatMap((row) =>
		row.main.kind === 'agent' ? [row.main, ...row.subRows] : row.subRows,
	);
}

/** Stopped on a prompt first, then failed, then finished; a working or idle Agent waits not. */
function waitingOf(row: WorkbenchWorkspaceAgentRowView): WorkbenchSearchWaiting | undefined {
	switch (row.status.tone) {
		case 'attention':
			return 0;
		case 'danger':
			return 1;
		case 'success':
			return 2;
		default:
			return undefined;
	}
}

interface WorkbenchSearchPlaceMachine {
	/** The machine named after `@`, as the sidebar marks it; null where nothing is marked. */
	readonly name: string | null;
	/** Whether that machine is saved but not connected now. */
	readonly offline: boolean;
}

/**
 * Where a terminal, or else a Workspace, runs: the machine's name, and whether it is not connected.
 * Without remote nodes nothing is marked.
 */
function machineReader(
	machines: WorkbenchOtherMachinesSnapshot | null,
): (presentationId: string | undefined, workspaceId: string) => WorkbenchSearchPlaceMachine {
	const placement: WorkbenchMachinePlacement | null = machines?.placement ?? null;
	const marks = machines?.marks ?? null;
	return (presentationId, workspaceId) => {
		const levels = placement?.levels;
		const machine =
			(presentationId === undefined ? undefined : levels?.terminals[presentationId]) ??
			levels?.workspaces[workspaceId];
		const row =
			machine === undefined ? undefined : placement?.rows.find((each) => each.machine === machine);
		const name =
			row?.name ??
			(presentationId === undefined ? undefined : marks?.agents[presentationId]?.name) ??
			marks?.workspaces[workspaceId]?.name ??
			null;
		return { name, offline: row?.end.kind === 'state' };
	};
}
