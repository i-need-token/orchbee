import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import { workspaceHoldsArea } from '../../project-workspace';
import {
	createDefaultWorkbenchClientView,
	createWorkbenchClientView,
	type WorkbenchClientView,
	type WorkbenchProjectWorkspaceRuntime,
	type WorkbenchPublication,
	type WorkbenchPublishedTab,
} from '../../workbench';
import type { WorkbenchSessionView } from './workbench-focus-recovery-storage';

/** Where a window relaunched by Update opens: the terminal it displayed, or the Workspace it showed. */
export type WorkbenchRelaunchPlace =
	| { readonly kind: 'terminal'; readonly presentationId: TerminalPresentationId }
	| { readonly kind: 'workspace'; readonly workspaceId: string };

/** What a window that reopens starts with. */
interface ReopenedWorkbenchView {
	readonly clientView: WorkbenchClientView;
	/** The Areas of Tabs that get the window's keys in their Workspaces, each Workspace's own last. */
	readonly focusedAreas: readonly string[];
}

type AreaView = WorkbenchClientView['terminalContexts'][number];

/** The Tab an Area of Tabs shows, its Panel that has the focus and the child terminal that one shows. */
interface ShownInArea {
	readonly activeChildPresentationId: TerminalPresentationId | null;
	readonly panelId: string;
	readonly tabId: string;
}

/** Where the window is: what it shows and where its keys are, for a later window to open at. */
export function readSessionView(runtime: WorkbenchProjectWorkspaceRuntime): WorkbenchSessionView {
	const { activeLocation, terminalContexts } = runtime.getClientView();
	return {
		areas: terminalContexts.flatMap(({ panelWorkspace, tabCollection, terminalContextId }) => {
			const shown = panelWorkspace.tabs.find(({ tabId }) => tabId === tabCollection.activeTabId);
			return shown === undefined
				? []
				: [{ panelId: shown.focusedPanelId, tabId: shown.tabId, terminalContextId }];
		}),
		focusedAreas: [...runtime.getFocusedAreas()],
		workspaceId: activeLocation.kind === 'workspace' ? activeLocation.workspaceId : null,
	};
}

/**
 * Reopens a window where it was left: in its Workspace, with the Tab each Area of Tabs showed and the
 * Panel of it that had the focus, and with the keys in the Areas that had them. `place` goes over
 * `left`: a terminal, in whichever Area of Tabs holds it now, with its Workspace, Tab and Panel, or a
 * Workspace by itself. What the publication no longer holds leaves the default view in its place.
 */
export function createReopenedWorkbenchView(
	publication: WorkbenchPublication,
	left: WorkbenchSessionView | null,
	place: WorkbenchRelaunchPlace | null,
): ReopenedWorkbenchView {
	const shown = new Map<string, ShownInArea>(
		left?.areas.map(({ panelId, tabId, terminalContextId }) => [
			terminalContextId,
			{ activeChildPresentationId: null, panelId, tabId },
		]),
	);
	const terminal =
		place?.kind === 'terminal' ? findTerminal(publication, place.presentationId) : null;
	if (terminal !== null) shown.set(terminal.terminalContextId, terminal.shown);
	const placeId = place?.kind === 'workspace' ? place.workspaceId : null;
	const { workspaces } = publication;
	const workspace =
		workspaces.find((each) =>
			terminal === null
				? each.id === placeId
				: workspaceHoldsArea(each, terminal.terminalContextId),
		) ?? workspaces.find(({ id }) => id === left?.workspaceId);
	const { activeLocation, expandedProjectIds, recentsExpanded, terminalContexts } =
		createDefaultWorkbenchClientView(publication);
	return {
		clientView: createWorkbenchClientView({
			activeLocation:
				workspace === undefined ? activeLocation : { kind: 'workspace', workspaceId: workspace.id },
			expandedProjectIds:
				workspace === undefined || workspace.projectId === null
					? expandedProjectIds
					: [...new Set([...expandedProjectIds, workspace.projectId])],
			recentsExpanded,
			terminalContexts: terminalContexts.map((area) =>
				showing(area, shown.get(area.terminalContextId)),
			),
		}),
		focusedAreas: [
			...(left?.focusedAreas ?? []),
			...(terminal === null ? [] : [terminal.terminalContextId]),
		],
	};
}

/** An Area of Tabs of a default view with `shown` in front, while it still has that Tab. */
function showing(area: AreaView, shown: ShownInArea | undefined): AreaView {
	const { tabs } = area.panelWorkspace;
	if (shown === undefined || !tabs.some(({ tabId }) => tabId === shown.tabId)) return area;
	const { activeChildPresentationId, panelId, tabId } = shown;
	return {
		...area,
		panelWorkspace: {
			tabs: tabs.map((tab) =>
				tab.tabId !== tabId || !tab.panels.some((panel) => panel.panelId === panelId)
					? tab
					: {
							...tab,
							focusedPanelId: panelId,
							panels: tab.panels.map((panel) =>
								panel.panelId === panelId ? { ...panel, activeChildPresentationId } : panel,
							),
						},
			),
		},
		tabCollection: {
			...area.tabCollection,
			activeTabId: tabId,
			selectedTabIds: [tabId],
			selectionAnchorId: tabId,
		},
	};
}

/** The Area of Tabs that holds a terminal and what it shows to show that one; null without it. */
function findTerminal(
	publication: WorkbenchPublication,
	presentationId: TerminalPresentationId,
): { readonly shown: ShownInArea; readonly terminalContextId: string } | null {
	for (const { tabs, terminalContextId } of publication.terminalContexts) {
		for (const tab of tabs) {
			const panel = findPanelOfTerminal(tab.root, presentationId);
			if (panel !== null) return { shown: { ...panel, tabId: tab.id }, terminalContextId };
		}
	}
	return null;
}

function findPanelOfTerminal(
	node: WorkbenchPublishedTab['root'],
	presentationId: TerminalPresentationId,
): Pick<ShownInArea, 'activeChildPresentationId' | 'panelId'> | null {
	if (node.kind === 'panel') {
		const { content, id: panelId } = node;
		if (content.kind !== 'terminal') return null;
		if (content.primaryPresentation.presentationId === presentationId) {
			return { activeChildPresentationId: null, panelId };
		}
		return content.childPresentations.some((child) => child.presentationId === presentationId)
			? { activeChildPresentationId: presentationId, panelId }
			: null;
	}
	for (const child of node.children) {
		const panel = findPanelOfTerminal(child.node, presentationId);
		if (panel !== null) return panel;
	}
	return null;
}
