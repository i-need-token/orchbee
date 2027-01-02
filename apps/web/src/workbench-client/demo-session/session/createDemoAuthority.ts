import type { ActionResult } from '@orchbee/actions';
import type { TabStripArrangementChange } from '@orchbee/tab-strip';
import type { WorkbenchAgentStartProvider } from '@orchbee/workbench-client-protocol';

import type {
	WorkbenchAuthority,
	WorkbenchAuthorityChange,
	WorkbenchAuthorityCloseContext,
	WorkbenchAuthorityClosure,
	WorkbenchAuthorityContext,
	WorkbenchAuthoritySplitRatioChange,
} from '../../../workbench';
import type { DemoAgentLabel } from '../terminal';
import type { DemoSession } from './DemoSession';
import { createDemoAgentCatalog } from './createDemoAgentCatalog';
import {
	demoPanelsOf,
	demoPresentationsOf,
	removeDemoPanel,
	replaceDemoNode,
	type DemoWorldNode,
	type DemoWorldPanel,
	type DemoWorldPresentation,
	type DemoWorldSplit,
	type DemoWorldTab,
	type DemoWorldWorkspace,
} from './demo-world';

/** The smallest share either side of a split holds, as the Server allows. */
const MINIMUM_SPLIT_PERCENT = 10;
const MINIMUM_RATIO = MINIMUM_SPLIT_PERCENT / 100;
const MAXIMUM_RATIO = 1 - MINIMUM_RATIO;
/** The TUI's keyboard step, which Make Wider and its siblings move a divider by. */
const RATIO_STEP = 0.05;
const RATIO_PRECISION = 100_000;

const CANCELLED: ActionResult<never> = { kind: 'cancelled' };
const COMPLETED: ActionResult<never> = { kind: 'completed' };
const CONFIRMATION_REQUIRED: ActionResult<never> = {
	code: 'confirmation-required',
	kind: 'blocked',
};
const SCOPE_CHANGED: ActionResult<never> = { code: 'scope-changed', kind: 'blocked' };
const UNCHANGED: ActionResult<never> = { kind: 'unchanged' };
const UNSUPPORTED: ActionResult<never> = { kind: 'unsupported' };

/** The Agents the simulated machine has installed, by the catalog's provider IDs. */
const DEMO_PROVIDERS: ReadonlyMap<WorkbenchAgentStartProvider, DemoAgentLabel> = new Map<
	WorkbenchAgentStartProvider,
	DemoAgentLabel
>([
	['antigravity', 'agy'],
	['claude-code', 'claude'],
	['codex', 'codex'],
	['opencode', 'opencode'],
]);

interface DemoTabPlace {
	readonly tab: DemoWorldTab;
	readonly workspace: DemoWorldWorkspace;
}

interface DemoPanelPlace extends DemoTabPlace {
	readonly panel: DemoWorldPanel;
}

function admissibleRatio(ratio: number): number {
	const clamped = Math.min(MAXIMUM_RATIO, Math.max(MINIMUM_RATIO, ratio));
	return Math.round(clamped * RATIO_PRECISION) / RATIO_PRECISION;
}

function splitsOf(node: DemoWorldNode): DemoWorldSplit[] {
	return node.kind === 'panel'
		? []
		: [node, ...splitsOf(node.first.node), ...splitsOf(node.second.node)];
}

/** How many Panels sit side by side along this axis, so each can get the same share. */
function axisUnits(node: DemoWorldNode, orientation: DemoWorldSplit['orientation']): number {
	return node.kind === 'split' && node.orientation === orientation
		? axisUnits(node.first.node, orientation) + axisUnits(node.second.node, orientation)
		: 1;
}

/** The deepest split on this axis that holds the Panel, the one whose divider touches its side. */
function nearestSplit(
	node: DemoWorldNode,
	panel: DemoWorldPanel,
	orientation: DemoWorldSplit['orientation'],
): { readonly holdsPanelFirst: boolean; readonly split: DemoWorldSplit } | null {
	if (node.kind === 'panel') return null;
	const holdsPanelFirst = demoPanelsOf(node.first.node).includes(panel);
	if (!holdsPanelFirst && !demoPanelsOf(node.second.node).includes(panel)) return null;
	return (
		nearestSplit(holdsPanelFirst ? node.first.node : node.second.node, panel, orientation) ??
		(node.orientation === orientation ? { holdsPanelFirst, split: node } : null)
	);
}

function moveRatio(split: DemoWorldSplit, ratio: number): boolean {
	const next = admissibleRatio(ratio);
	if (Math.abs(next - split.ratio) < 0.5 / RATIO_PRECISION) return false;
	split.ratio = next;
	return true;
}

function moveBefore<Item>(items: Item[], item: Item, before: Item | null): void {
	items.splice(items.indexOf(item), 1);
	const at = before === null ? -1 : items.indexOf(before);
	if (at === -1) items.push(item);
	else items.splice(at, 0, item);
}

/**
 * The simulated Server's answers to the Workbench: what a visitor does to the shape of the Session
 * commits at once and publishes before it settles, as a Server settles only once its publication
 * carries the change. Everything that would need a real machine, such as a new Workspace in a folder,
 * answers unsupported.
 */
export function createDemoAuthority(session: DemoSession): WorkbenchAuthority {
	const { world } = session;
	const workspaceOf = (workspaceId: string): DemoWorldWorkspace | undefined =>
		world.workspaces.find((workspace) => workspace.workspaceId === workspaceId);
	const contextOf = (terminalContextId: string): DemoWorldWorkspace | undefined =>
		world.workspaces.find((workspace) => workspace.terminalContextId === terminalContextId);
	const tabOf = (terminalContextId: string, tabId: string): DemoTabPlace | null => {
		const workspace = contextOf(terminalContextId);
		const tab = workspace?.tabs.find((candidate) => candidate.tabId === tabId);
		return workspace === undefined || tab === undefined ? null : { tab, workspace };
	};
	const panelOf = (
		terminalContextId: string,
		tabId: string,
		panelId: string,
	): DemoPanelPlace | null => {
		const place = tabOf(terminalContextId, tabId);
		const panel = place === null ? undefined : findPanel(place.tab, panelId);
		return place === null || panel === undefined ? null : { ...place, panel };
	};
	const busy = (presentations: readonly DemoWorldPresentation[]): boolean =>
		presentations.some((presentation) => session.busy(presentation.presentationId));
	const committed = (context: WorkbenchAuthorityContext): void => {
		context.markCommitted();
		session.publish();
	};

	const changeNavigation = (
		change: Extract<
			WorkbenchAuthorityChange,
			{
				readonly type:
					| 'project-dissolved'
					| 'project-renamed'
					| 'project-reordered'
					| 'workspace-moved'
					| 'workspace-project-created'
					| 'workspace-project-set'
					| 'workspace-updated';
			}
		>,
	): ActionResult<void> => {
		switch (change.type) {
			case 'project-dissolved': {
				const project = world.projects.find((each) => each.projectId === change.projectId);
				if (project === undefined) return SCOPE_CHANGED;
				for (const workspace of world.workspaces) {
					if (workspace.projectId === project.projectId) workspace.projectId = null;
				}
				world.projects.splice(world.projects.indexOf(project), 1);
				return COMPLETED;
			}
			case 'project-renamed': {
				const project = world.projects.find((each) => each.projectId === change.projectId);
				if (project === undefined) return SCOPE_CHANGED;
				if (project.label === change.name) return UNCHANGED;
				project.label = change.name;
				return COMPLETED;
			}
			case 'project-reordered': {
				const project = world.projects.find((each) => each.projectId === change.projectId);
				const before =
					change.beforeProjectId === null
						? null
						: world.projects.find((each) => each.projectId === change.beforeProjectId);
				if (project === undefined || before === undefined) return SCOPE_CHANGED;
				moveBefore(world.projects, project, before);
				return COMPLETED;
			}
			case 'workspace-moved': {
				const workspace = workspaceOf(change.workspaceId);
				const before =
					change.beforeWorkspaceId === null ? null : workspaceOf(change.beforeWorkspaceId);
				if (workspace === undefined || before === undefined) return SCOPE_CHANGED;
				workspace.projectId = change.projectId;
				moveBefore(world.workspaces, workspace, before);
				return COMPLETED;
			}
			case 'workspace-project-created': {
				const workspace = workspaceOf(change.workspaceId);
				if (workspace === undefined) return SCOPE_CHANGED;
				workspace.projectId = session.addProject(change.name).projectId;
				moveBefore(world.workspaces, workspace, null);
				return COMPLETED;
			}
			case 'workspace-project-set': {
				const workspace = workspaceOf(change.workspaceId);
				if (workspace === undefined) return SCOPE_CHANGED;
				if (workspace.projectId === change.projectId) return UNCHANGED;
				workspace.projectId = change.projectId;
				moveBefore(world.workspaces, workspace, null);
				return COMPLETED;
			}
			case 'workspace-updated': {
				const workspace = workspaceOf(change.workspaceId);
				if (workspace === undefined) return SCOPE_CHANGED;
				if (workspace.label === change.name) return UNCHANGED;
				workspace.label = change.name;
				return COMPLETED;
			}
		}
	};

	const changeRatios = (change: WorkbenchAuthoritySplitRatioChange): ActionResult<void> => {
		const place = tabOf(change.terminalContextId, change.tabId);
		if (place === null) return SCOPE_CHANGED;
		const { tab } = place;
		switch (change.type) {
			case 'split-ratio-set': {
				const split = splitsOf(tab.root).find((each) => each.splitId === change.splitId);
				if (split === undefined) return SCOPE_CHANGED;
				return moveRatio(split, change.leadingWeight / 100) ? COMPLETED : UNCHANGED;
			}
			case 'panel-size-adjusted': {
				const panel = findPanel(tab, change.panelId);
				if (panel === undefined) return SCOPE_CHANGED;
				const nearest = nearestSplit(
					tab.root,
					panel,
					change.adjustment === 'narrower' || change.adjustment === 'wider'
						? 'horizontal'
						: 'vertical',
				);
				if (nearest === null) return UNCHANGED;
				const growth =
					(change.adjustment === 'taller' || change.adjustment === 'wider' ? 1 : -1) * RATIO_STEP;
				const ratio = nearest.split.ratio + (nearest.holdsPanelFirst ? growth : -growth);
				return moveRatio(nearest.split, ratio) ? COMPLETED : UNCHANGED;
			}
			case 'panels-equalized': {
				let moved = false;
				for (const split of splitsOf(tab.root)) {
					const units = axisUnits(split.first.node, split.orientation);
					const ratio = units / (units + axisUnits(split.second.node, split.orientation));
					moved = moveRatio(split, ratio) || moved;
				}
				return moved ? COMPLETED : UNCHANGED;
			}
		}
	};

	const changeTabs = (
		workspace: DemoWorldWorkspace,
		change: TabStripArrangementChange,
	): ActionResult<void> => {
		const { tabs } = workspace;
		switch (change.kind) {
			case 'tab-moved': {
				const tab = tabs.find((each) => each.tabId === change.tabId);
				if (tab === undefined) return SCOPE_CHANGED;
				const from = tabs.indexOf(tab);
				const targets = { first: 0, last: tabs.length - 1, next: from + 1, previous: from - 1 };
				const to = Math.max(0, Math.min(tabs.length - 1, targets[change.direction]));
				if (to === from) return UNCHANGED;
				tabs.splice(from, 1);
				tabs.splice(to, 0, tab);
				return COMPLETED;
			}
			case 'tabs-dragged': {
				// The demo keeps no Tab groups, so a drag only reorders.
				if (change.groupId !== null) return UNSUPPORTED;
				const holds =
					tabs.length === change.sourceOrder.length &&
					tabs.every((tab, index) => tab.tabId === change.sourceOrder[index]);
				if (!holds) return SCOPE_CHANGED;
				const dragged = new Set(change.tabIds);
				const moving = tabs.filter((tab) => dragged.has(tab.tabId));
				const staying = tabs.filter((tab) => !dragged.has(tab.tabId));
				const at = change.sourceOrder
					.slice(0, change.insertIndex)
					.filter((tabId) => !dragged.has(tabId)).length;
				const next = [...staying.slice(0, at), ...moving, ...staying.slice(at)];
				if (next.every((tab, index) => tab === tabs[index])) return UNCHANGED;
				tabs.splice(0, tabs.length, ...next);
				return COMPLETED;
			}
			default:
				return UNSUPPORTED;
		}
	};

	const changePanels = (
		change: Extract<
			WorkbenchAuthorityChange,
			{ readonly type: 'panel-moved' | 'panel-renamed' | 'panels-swapped' }
		>,
	): ActionResult<void> => {
		const place = panelOf(change.terminalContextId, change.tabId, change.panelId);
		if (place === null) return SCOPE_CHANGED;
		const { panel, tab } = place;
		if (change.type === 'panel-renamed') {
			const label = change.label?.trim() ?? '';
			const customLabel = label === '' ? null : label;
			if (panel.primary.customLabel === customLabel) return UNCHANGED;
			panel.primary.customLabel = customLabel;
			return COMPLETED;
		}
		const target = findPanel(tab, change.targetPanelId);
		if (target === undefined) return SCOPE_CHANGED;
		if (target === panel) return UNCHANGED;
		if (change.type === 'panels-swapped') {
			const at = session.parentOf(tab, panel);
			const other = session.parentOf(tab, target);
			if (at === null || other === null) return UNCHANGED;
			at.split[at.side].node = target;
			other.split[other.side].node = panel;
			return COMPLETED;
		}
		const root = removeDemoPanel(tab.root, panel);
		if (root === null) return UNCHANGED;
		const horizontal = change.direction === 'left' || change.direction === 'right';
		const leading = change.direction === 'left' || change.direction === 'above';
		const split = session.split(
			horizontal ? 'horizontal' : 'vertical',
			leading ? panel : target,
			leading ? target : panel,
		);
		tab.root = replaceDemoNode(root, target, split);
		return COMPLETED;
	};

	const applyChange = (change: WorkbenchAuthorityChange): ActionResult<void> => {
		switch (change.type) {
			case 'project-dissolved':
			case 'project-renamed':
			case 'project-reordered':
			case 'workspace-moved':
			case 'workspace-project-created':
			case 'workspace-project-set':
			case 'workspace-updated':
				return changeNavigation(change);
			case 'split-ratio-set':
			case 'panel-size-adjusted':
			case 'panels-equalized':
				return changeRatios(change);
			case 'tab-renamed': {
				const place = tabOf(change.terminalContextId, change.tabId);
				if (place === null) return SCOPE_CHANGED;
				if (place.tab.label === change.label) return UNCHANGED;
				place.tab.label = change.label;
				return COMPLETED;
			}
			case 'tabs-changed': {
				const workspace = contextOf(change.terminalContextId);
				return workspace === undefined ? SCOPE_CHANGED : changeTabs(workspace, change.change);
			}
			case 'panel-moved':
			case 'panel-renamed':
			case 'panels-swapped':
				return changePanels(change);
			case 'machine-set':
				return UNSUPPORTED;
		}
	};

	/** What a close removes, so a confirmation is withdrawn once that changed. */
	const closureFacts = (closure: WorkbenchAuthorityClosure): string => {
		switch (closure.type) {
			case 'workspace-close':
			case 'workspace-close-if-idle': {
				const workspace = workspaceOf(closure.workspaceId);
				return workspace === undefined ? '' : workspacePresentations(workspace).join(',');
			}
			case 'project-workspaces-close':
				return world.workspaces
					.filter((workspace) => workspace.projectId === closure.projectId)
					.flatMap(workspacePresentations)
					.join(',');
			case 'tabs-close':
			case 'tabs-close-if-idle':
				return closure.tabIds
					.flatMap((tabId) => {
						const place = tabOf(closure.terminalContextId, tabId);
						return place === null
							? ['-']
							: demoPresentationsOf(place.tab.root).map((each) => each.presentationId);
					})
					.join(',');
			case 'panel-close':
			case 'panel-close-if-idle': {
				const place = panelOf(closure.terminalContextId, closure.tabId, closure.panelId);
				if (place === null) return '';
				return [place.panel.primary, ...place.panel.children]
					.map((each) => each.presentationId)
					.join(',');
			}
			// The demo takes no Area command, so none of its closes reaches it.
			case 'content-close':
			case 'content-close-if-idle':
				return '';
		}
	};

	const closeNow = (
		context: WorkbenchAuthorityCloseContext,
		closure: WorkbenchAuthorityClosure,
	): ActionResult<void> => {
		const ifIdle = closure.type.endsWith('-if-idle');
		switch (closure.type) {
			case 'workspace-close':
			case 'workspace-close-if-idle': {
				const workspace = workspaceOf(closure.workspaceId);
				if (workspace === undefined) return SCOPE_CHANGED;
				if (ifIdle && busy(workspace.tabs.flatMap((tab) => demoPresentationsOf(tab.root)))) {
					return CONFIRMATION_REQUIRED;
				}
				world.workspaces.splice(world.workspaces.indexOf(workspace), 1);
				committed(context);
				context.markLeft?.();
				return COMPLETED;
			}
			case 'project-workspaces-close': {
				if (!world.projects.some((project) => project.projectId === closure.projectId)) {
					return SCOPE_CHANGED;
				}
				// The Project stays, as the Server keeps a Project whose Workspaces all closed.
				const staying = world.workspaces.filter(
					(workspace) => workspace.projectId !== closure.projectId,
				);
				world.workspaces.splice(0, world.workspaces.length, ...staying);
				committed(context);
				context.markLeft?.();
				return COMPLETED;
			}
			case 'tabs-close':
			case 'tabs-close-if-idle': {
				const places = closure.tabIds.map((tabId) => tabOf(closure.terminalContextId, tabId));
				const tabs = places.flatMap((place) => (place === null ? [] : [place.tab]));
				const [first] = places;
				if (first === undefined || first === null || tabs.length !== places.length) {
					return SCOPE_CHANGED;
				}
				if (ifIdle && busy(tabs.flatMap((tab) => demoPresentationsOf(tab.root)))) {
					return CONFIRMATION_REQUIRED;
				}
				for (const tab of tabs) first.workspace.tabs.splice(first.workspace.tabs.indexOf(tab), 1);
				committed(context);
				if (tabs.length === 1) context.markLeft?.();
				return COMPLETED;
			}
			case 'panel-close':
			case 'panel-close-if-idle': {
				const place = panelOf(closure.terminalContextId, closure.tabId, closure.panelId);
				if (place === null) return SCOPE_CHANGED;
				const { panel, tab, workspace } = place;
				if (closure.presentationId !== undefined) {
					const child = panel.children.find(
						(each) => each.presentationId === closure.presentationId,
					);
					if (child === undefined) return SCOPE_CHANGED;
					if (ifIdle && busy([child])) return CONFIRMATION_REQUIRED;
					panel.children.splice(panel.children.indexOf(child), 1);
					committed(context);
					return COMPLETED;
				}
				if (ifIdle && busy([panel.primary, ...panel.children])) return CONFIRMATION_REQUIRED;
				const last = demoPanelsOf(tab.root).length === 1;
				session.removePanel(workspace, tab, panel);
				committed(context);
				if (last) context.markLeft?.();
				return COMPLETED;
			}
			case 'content-close':
			case 'content-close-if-idle':
				return { kind: 'unsupported' };
		}
	};

	const startLabel = (
		agentStart: WorkbenchAgentStartProvider | undefined,
	): DemoAgentLabel | null | undefined =>
		agentStart === undefined ? null : DEMO_PROVIDERS.get(agentStart);

	const newTerminal = (
		workspace: DemoWorldWorkspace,
		directory: string,
		label: DemoAgentLabel | null,
	): DemoWorldPresentation =>
		label === null
			? session.newShell(workspace, directory)
			: session.newAgent(workspace, directory, label);

	// Of every Agent the Server can start, the simulated machine has the four the story runs.
	const catalogSnapshot = createDemoAgentCatalog(new Set(DEMO_PROVIDERS.keys()), [
		'claude-code',
		'codex',
	]);

	return {
		acknowledgeAgentCompletion: (presentationId) => {
			session.agentReports.acknowledge(presentationId);
		},
		// As the Server does, it types nothing into a terminal whose shell is not at its prompt.
		startAgentInTerminal: (presentationId, providerId) => {
			const label = DEMO_PROVIDERS.get(providerId);
			return Promise.resolve(
				label !== undefined && session.startAgentInTerminal(presentationId, label),
			);
		},
		agentCatalog: {
			getSnapshot: () => catalogSnapshot,
			refresh: () => undefined,
			subscribe: () => () => undefined,
		},
		agentConfirmations: session.agentConfirmations,
		childTerminalActions: true,
		minimumSplitPercent: MINIMUM_SPLIT_PERCENT,
		change: (context, change) => {
			if (context.signal.aborted) return Promise.resolve(CANCELLED);
			const result = applyChange(change);
			if (result.kind === 'completed') committed(context);
			return Promise.resolve(result);
		},
		close: (context, closure) =>
			Promise.resolve(context.signal.aborted ? CANCELLED : closeNow(context, closure)),
		create: () => Promise.resolve(UNSUPPORTED),
		createProject: (context, name) => {
			if (context.signal.aborted) return Promise.resolve(CANCELLED);
			const { projectId } = session.addProject(name);
			committed(context);
			return Promise.resolve({ kind: 'completed', value: { projectId } });
		},
		createChildTerminal: (context, creation) => {
			if (context.signal.aborted) return Promise.resolve(CANCELLED);
			const label = startLabel(creation.agentStart);
			if (label === undefined || creation.profile !== undefined) {
				return Promise.resolve(UNSUPPORTED);
			}
			const place = panelOf(creation.terminalContextId, creation.tabId, creation.panelId);
			if (place === null) return Promise.resolve(SCOPE_CHANGED);
			const directory = creation.cwd ?? session.directoryOf(place.panel.primary);
			const presentation = newTerminal(place.workspace, directory, label);
			session.addChild(place.panel, presentation);
			committed(context);
			return Promise.resolve({
				kind: 'completed',
				value: {
					panelId: place.panel.panelId,
					presentationId: presentation.presentationId,
					tabId: place.tab.tabId,
					terminalContextId: place.workspace.terminalContextId,
					terminalStarted: true,
				},
			});
		},
		createPanelTerminal: (context, creation) => {
			if (context.signal.aborted) return Promise.resolve(CANCELLED);
			const label = startLabel(creation.agentStart);
			if (label === undefined) return Promise.resolve(UNSUPPORTED);
			const place = panelOf(creation.terminalContextId, creation.tabId, creation.panelId);
			if (place === null) return Promise.resolve(SCOPE_CHANGED);
			const directory = creation.cwd ?? session.directoryOf(place.panel.primary);
			const presentation = newTerminal(place.workspace, directory, label);
			const created = session.splitPanel(place.tab, place.panel, creation.direction, presentation);
			committed(context);
			return Promise.resolve({
				kind: 'completed',
				value: {
					panelId: created.panelId,
					presentationId: presentation.presentationId,
					tabId: place.tab.tabId,
					terminalContextId: place.workspace.terminalContextId,
					terminalStarted: true,
				},
			});
		},
		createTab: (context, creation) => {
			if (context.signal.aborted) return Promise.resolve(CANCELLED);
			const label = startLabel(creation.agentStart);
			const { placement } = creation;
			if (
				label === undefined ||
				creation.profile !== undefined ||
				placement?.kind === 'in-group' ||
				placement?.kind === 'new-group'
			) {
				return Promise.resolve(UNSUPPORTED);
			}
			const workspace = contextOf(creation.terminalContextId);
			if (workspace === undefined) return Promise.resolve(SCOPE_CHANGED);
			const after =
				placement === null
					? undefined
					: workspace.tabs.find((tab) => tab.tabId === placement.tabId);
			if (placement !== null && after === undefined) return Promise.resolve(SCOPE_CHANGED);
			const presentation = newTerminal(workspace, creation.cwd ?? workspace.path, label);
			const tab = session.addTab(workspace, session.panel(presentation), {
				after,
				label: placement?.kind === 'duplicate' ? (after?.label ?? null) : null,
			});
			committed(context);
			return Promise.resolve({
				kind: 'completed',
				value: {
					tabId: tab.tabId,
					terminalContextId: workspace.terminalContextId,
					terminalStarted: true,
				},
			});
		},
		duplicateTabs: () => Promise.resolve(UNSUPPORTED),
		terminalDirectory: (workspaceId, terminal) => {
			const located = session.locate(terminal.presentationId);
			if (located === null || located.workspace.workspaceId !== workspaceId) {
				return Promise.resolve(workspaceOf(workspaceId)?.path ?? null);
			}
			const presentation = [located.panel.primary, ...located.panel.children].find(
				(each) => each.presentationId === terminal.presentationId,
			);
			return Promise.resolve(
				presentation === undefined ? located.workspace.path : session.directoryOf(presentation),
			);
		},
		watchClose: (closure, onChanged) => {
			const expected = closureFacts(closure);
			return session.subscribePublications(() => {
				if (closureFacts(closure) !== expected) onChanged();
			});
		},
	};
}

function findPanel(tab: DemoWorldTab, panelId: string): DemoWorldPanel | undefined {
	return demoPanelsOf(tab.root).find((panel) => panel.panelId === panelId);
}

function workspacePresentations(workspace: DemoWorldWorkspace): string[] {
	return workspace.tabs.flatMap((tab) =>
		demoPresentationsOf(tab.root).map((presentation) => presentation.presentationId),
	);
}
