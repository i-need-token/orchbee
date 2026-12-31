import { agentObservationMessages, type IntlShape } from '@orchbee/i18n';

import { listWorkspaceAreaContexts, type WorkbenchWorkspace } from '../../project-workspace';
import {
	collectPanelLeaves,
	panelTerminal,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchAgentNotificationCandidate } from '../model/WorkbenchAgentNotificationScheduler';
import {
	findWorkbenchAgentDestination,
	type WorkbenchAgentDestination,
	type WorkbenchAgentNavigationInput,
} from '../model/project-workbench-agent-overview';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import { workbenchNameKey } from '../model/workbenchNameKey';
import type { WorkbenchAgentNotification } from '../types/workbench-agent-notification';
import type { WorkbenchWorkspaceLocationSource } from '../types/workbench-workspace-location';
import {
	formatWorkbenchAgentNoticeBody,
	type WorkbenchAgentNoticePlace,
} from './formatWorkbenchAgentNoticeBody';
import { formatWorkbenchAgentName } from './workbench-agent-names';
import { workbenchFolderName } from './workbench-workspace-location-line';

interface ProjectWorkbenchAgentNotificationOptions {
	readonly candidate: WorkbenchAgentNotificationCandidate;
	readonly intl: IntlShape;
	/** Where the Workspaces stand, as last observed; absent where the host reads none. */
	readonly locations: WorkbenchWorkspaceLocationSource | undefined;
	readonly navigateAgent: (input: WorkbenchAgentNavigationInput) => void;
	readonly runtime: WorkbenchProjectWorkspaceRuntime;
	/** The label of the Session the Agent runs in while two or more Sessions exist, else null. */
	readonly session: string | null;
}

/**
 * A notification about a terminal this Workbench still holds; activating it opens that terminal
 * while the same incarnation still hosts the Agent, and otherwise opens nothing else.
 */
export function projectWorkbenchAgentNotification({
	candidate,
	intl,
	locations,
	navigateAgent,
	runtime,
	session,
}: ProjectWorkbenchAgentNotificationOptions): WorkbenchAgentNotification | null {
	const destination = findWorkbenchAgentDestination(runtime, candidate.presentationId);
	if (destination === null) return null;
	const { agent, binding, sequence } = candidate.observation;
	return {
		key: `${destination.presentationId}\0${binding}\0${sequence}`,
		notification: {
			body: formatWorkbenchAgentNoticeBody(intl, agent, {
				...noticePlace(runtime, destination, locations),
				session,
			}),
			onActivate: () =>
				navigateAgent({
					binding,
					presentationId: destination.presentationId,
					workspaceId: destination.workspaceId,
				}),
			// A newer notification about the same terminal replaces the older one.
			tag: `orchbee-agent:${destination.presentationId}`,
			title: intl.formatMessage(
				candidate.kind === 'done'
					? agentObservationMessages.notificationDoneTitle
					: agentObservationMessages.notificationRequestTitle,
				{ provider: formatWorkbenchAgentName(intl, agent) },
			),
		},
	};
}

/** The names a person gave the Tab and the Panel of `destination`, and its places among several. */
function noticePlace(
	runtime: WorkbenchProjectWorkspaceRuntime,
	destination: WorkbenchAgentDestination,
	locations: WorkbenchWorkspaceLocationSource | undefined,
): Omit<WorkbenchAgentNoticePlace, 'session'> {
	const { panelId, panelPosition, tabId, terminalContextId, terminalPosition, workspaceId } =
		destination;
	const workspace = runtime.getSnapshot().workspaces.find(({ id }) => id === workspaceId);
	const tabs = workspace === undefined ? [] : workspaceTabs(runtime, workspace);
	const index = tabs.findIndex((tab) => tab.id === tabId);
	const tab = tabs[index];
	const terminals = tab?.panels.find(({ id }) => id === panelId)?.terminals ?? null;
	const panelName = terminals?.primaryPresentation.customTitle ?? null;
	const terminalName = destination.terminalNames.customTitle ?? null;
	const leadsWorkspace =
		workspace?.terminalContextId === terminalContextId &&
		index === 0 &&
		panelPosition === 1 &&
		terminalPosition.kind === 'primary';
	return {
		checkout: checkoutName(destination, leadsWorkspace, locations),
		panelName,
		panelNameRepeats: repeats(
			panelName,
			tabs.flatMap(({ panels }) =>
				panels.map((panel) => panel.terminals?.primaryPresentation.customTitle),
			),
		),
		panelPosition: (tab?.panels.length ?? 0) > 1 ? panelPosition : null,
		tabName: tab?.name ?? null,
		tabNameRepeats: repeats(
			tab?.name ?? null,
			tabs.map(({ name }) => name),
		),
		tabPosition: tabs.length > 1 ? index + 1 : null,
		terminal:
			terminals === null || terminals.childPresentations.length === 0
				? null
				: {
						...terminalPosition,
						// Of two child terminals with one name, each goes by its place.
						name: repeats(
							terminalName,
							terminals.childPresentations.map(({ customTitle }) => customTitle),
						)
							? null
							: terminalName,
					},
		workspace: destination.workspaceName,
	};
}

/** A Workspace's Tabs, its docked Areas' in the layout's order, then its floating windows'. */
function workspaceTabs(runtime: WorkbenchProjectWorkspaceRuntime, workspace: WorkbenchWorkspace) {
	return listWorkspaceAreaContexts(workspace).flatMap((terminalContextId) => {
		const store = runtime.getTerminalContext(terminalContextId)?.panelWorkspaceStore;
		const roots = new Map(store?.getSnapshot().tabs.map((tab) => [tab.tabId, tab.root] as const));
		return (store?.getTabTitlePolicies() ?? []).map(({ customTitle, tabId }) => {
			const root = roots.get(tabId);
			const panels = root === undefined ? [] : collectPanelLeaves(root);
			return {
				id: tabId,
				name: customTitle,
				panels: panels.map((panel) => ({ id: panel.id, terminals: panelTerminal(panel) })),
			};
		});
	});
}

/** Whether `name` stands more than once among `names`, where names a person would read alike count. */
function repeats(name: string | null, names: readonly (string | null | undefined)[]): boolean {
	if (name === null) return false;
	const key = workbenchNameKey(name);
	return (
		names.filter((other) => typeof other === 'string' && workbenchNameKey(other) === key).length > 1
	);
}

/**
 * The branch of the Workspace's folder for a terminal that is there: the one that leads the
 * Workspace, whose folder is the Workspace's, or one whose own folder this window knows to be the
 * same. One in another folder goes by that folder's name, since nobody reads its branch, and one
 * whose folder is unknown by nothing, rather than by a branch it may not be on. Git is read only while
 * something shows branches, such as the sidebar, so a while after that no branch is named either.
 */
function checkoutName(
	{ currentDirectory, workspaceId }: WorkbenchAgentDestination,
	leadsWorkspace: boolean,
	locations: WorkbenchWorkspaceLocationSource | undefined,
): string | null {
	const location = locations?.getSnapshot().get(workspaceId);
	const branch = locations?.isCurrent() === true ? (location?.git?.branch ?? null) : null;
	if (leadsWorkspace) return branch;
	if (currentDirectory === null) return null;
	const folder = locations?.shortenFolder?.(currentDirectory) ?? currentDirectory;
	return folder === location?.folder ? branch : workbenchFolderName(folder);
}
