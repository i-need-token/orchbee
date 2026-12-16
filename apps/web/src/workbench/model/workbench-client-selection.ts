import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import { listWorkspaceAreaContexts, workspaceHoldsArea } from '../../project-workspace';
import {
	collectPanelLeaves,
	findPanel,
	getDisplayedTerminal,
	panelContentId,
	panelTerminal,
	panelTerminalPresentations,
	type PanelLeaf,
	type PanelWorkspaceEvent,
	type TabPanelWorkspace,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type {
	WorkbenchProjectWorkspaceRuntime,
	WorkbenchTerminalContext,
} from './WorkbenchProjectWorkspaceRuntime';

/** What a window shows, in the terms every Client uses to report its view to the Server. */
export interface WorkbenchClientSelection {
	/** How many Panels the shown Tab holds: zero exactly when the Workspace has no Tab. */
	readonly panelCount: number;
	/** The Panel the Tab draws in front: the one filling the Tab, else the focused one. */
	readonly panelId: string | null;
	readonly tabId: string | null;
	readonly terminalContextId: string;
	/** Whether that Panel fills its Tab. As in the TUI, a Tab of one Panel never counts as zoomed. */
	readonly zoomed: boolean;
}

/** Where a Client is asked to look. A Panel names its Tab, and both name their Workspace's context. */
export type WorkbenchClientTarget =
	| { readonly kind: 'context'; readonly terminalContextId: string }
	| { readonly kind: 'tab'; readonly tabId: string; readonly terminalContextId: string }
	| {
			/**
			 * The content the Panel holds, by its content id, a terminal's being its main terminal's;
			 * nothing shows while the Panel holds another.
			 */
			readonly contentId?: string | undefined;
			readonly kind: 'panel';
			readonly panelId: string;
			/**
			 * The terminal the Panel shows afterwards: its main terminal, or a child terminal its drawer
			 * then shows. Absent, the Panel keeps showing what it showed.
			 */
			readonly presentationId?: TerminalPresentationId | undefined;
			readonly tabId: string;
			readonly terminalContextId: string;
			/** Whether the Panel fills its Tab afterwards; absent, a zoomed Tab stays zoomed on it. */
			readonly zoomed?: boolean | undefined;
	  };

type WorkbenchClientNavigation =
	/** Nothing changed: the Workspace, Tab or Panel the target names is not there. */
	{ readonly kind: 'unavailable' } | { readonly changed: boolean; readonly kind: 'shown' };

const UNAVAILABLE: WorkbenchClientNavigation = { kind: 'unavailable' };

/**
 * Reads what the window shows: null while it shows no Workspace, and undefined while what it shows
 * is not settled, such as a Tab whose Panels are not there yet. It names the Area of Tabs the keys
 * act on, docked or floating, else the first docked Area.
 */
export function readWorkbenchClientSelection(
	runtime: WorkbenchProjectWorkspaceRuntime,
): WorkbenchClientSelection | null | undefined {
	const { activeLocation, workspaces } = runtime.getSnapshot();
	if (activeLocation.kind !== 'workspace') return null;
	const workspace = workspaces.find(({ id }) => id === activeLocation.workspaceId);
	const docked =
		workspace === undefined ? null : runtime.getTerminalContext(workspace.terminalContextId);
	if (docked === null) return undefined;
	const context = runtime.getFocusedTerminalContext() ?? docked;
	const { terminalContextId } = context;
	const tabId = context.tabModel.getSnapshot().activeTabId;
	if (tabId === null) {
		return { panelCount: 0, panelId: null, tabId: null, terminalContextId, zoomed: false };
	}
	const tab = panelTab(context, tabId);
	if (tab === null) return undefined;
	const panelCount = collectPanelLeaves(tab.root).length;
	const zoomedPanelId = panelCount > 1 ? tab.maximizedPanelId : null;
	return {
		panelCount,
		panelId: zoomedPanelId ?? tab.focusedPanelId,
		tabId,
		terminalContextId,
		zoomed: zoomedPanelId !== null,
	};
}

/** The terminal a Panel shows: its active child terminal, else its own; null once the Panel is gone. */
export function readWorkbenchShownPresentationId(
	runtime: WorkbenchProjectWorkspaceRuntime,
	{ panelId, tabId, terminalContextId }: Extract<WorkbenchClientTarget, { readonly kind: 'panel' }>,
): string | null {
	const context = runtime.getTerminalContext(terminalContextId);
	const tab = context === null ? null : panelTab(context, tabId);
	const panel = tab === null ? null : findPanel(tab.root, panelId);
	return panel === null ? null : (getDisplayedTerminal(panel)?.presentationId ?? null);
}

/**
 * Shows a target as the TUI does. A Workspace returns to the Tab and Panel it showed last unless the
 * target names them, a zoomed Tab stays zoomed onto the Panel that takes its focus, and only a Tab of
 * several Panels zooms. Nothing changes when a part the target names is missing. The Workspace is
 * shown last, so the window's route moves once, straight to the Tab the target leaves shown. A
 * floating Area's target selects its Tab and Panel there; showing its window is the caller's.
 */
export function showWorkbenchClientTarget(
	runtime: WorkbenchProjectWorkspaceRuntime,
	target: WorkbenchClientTarget,
): WorkbenchClientNavigation {
	const workspace = runtime
		.getSnapshot()
		.workspaces.find((each) => workspaceHoldsArea(each, target.terminalContextId));
	const context =
		workspace === undefined ? null : runtime.getTerminalContext(target.terminalContextId);
	if (workspace === undefined || context === null) return UNAVAILABLE;
	let changed = false;
	if (target.kind !== 'context') {
		const tabs = context.tabModel.getSnapshot();
		const tab = panelTab(context, target.tabId);
		const panel =
			tab === null || target.kind !== 'panel' ? null : findPanel(tab.root, target.panelId);
		if (
			tab === null ||
			!tabs.tabs.some(({ id }) => id === target.tabId) ||
			(target.kind === 'panel' &&
				(panel === null ||
					!holdsTerminal(panel, target.presentationId) ||
					!holdsContent(panel, target.contentId)))
		) {
			return UNAVAILABLE;
		}
		if (tabs.activeTabId !== target.tabId) {
			context.tabModel.selectTab(target.tabId);
			changed = true;
		}
		if (target.kind === 'panel' && panel !== null) {
			for (const event of [panelFocusEvent(tab, target), ...terminalShownEvents(panel, target)]) {
				if (event !== null) {
					changed = context.panelWorkspaceStore.transition(event).outcome === 'applied' || changed;
				}
			}
		}
	}
	const { activeLocation } = runtime.getSnapshot();
	if (activeLocation.kind !== 'workspace' || activeLocation.workspaceId !== workspace.id) {
		changed =
			runtime.transition({ type: 'workspace-activated', workspaceId: workspace.id }).outcome ===
				'applied' || changed;
	}
	return { changed, kind: 'shown' };
}

/** The one change that focuses the Panel and leaves its Tab zoomed as the target asks, if any. */
function panelFocusEvent(
	tab: TabPanelWorkspace,
	{ panelId, tabId, zoomed }: Extract<WorkbenchClientTarget, { readonly kind: 'panel' }>,
): PanelWorkspaceEvent | null {
	const several = collectPanelLeaves(tab.root).length > 1;
	const zoom = several && (zoomed ?? tab.maximizedPanelId !== null);
	if (zoom) {
		// Maximizing another Panel moves the zoom onto it and focuses it in one step.
		if (tab.maximizedPanelId !== panelId)
			return { panelId, tabId, type: 'panel-maximization-toggled' };
	} else if (tab.maximizedPanelId !== null) {
		return { panelId, tabId, type: 'panel-revealed' };
	}
	return tab.focusedPanelId === panelId ? null : { panelId, tabId, type: 'panel-focused' };
}

/** The content a Panel shows, by its content id; null once the Panel is gone. */
export function readWorkbenchShownContentId(
	runtime: WorkbenchProjectWorkspaceRuntime,
	{ panelId, tabId, terminalContextId }: Extract<WorkbenchClientTarget, { readonly kind: 'panel' }>,
): string | null {
	const context = runtime.getTerminalContext(terminalContextId);
	const tab = context === null ? null : panelTab(context, tabId);
	const panel = tab === null ? null : findPanel(tab.root, panelId);
	return panel === null ? null : panelContentId(panel.content);
}

/** Whether the Panel holds the content a target names; a target that names none asks for none. */
function holdsContent(panel: PanelLeaf, contentId: string | undefined): boolean {
	return contentId === undefined || panelContentId(panel.content) === contentId;
}

/**
 * Whether the Panel holds the terminal a target names, as its main terminal or a child; a target
 * that names none asks for no terminal.
 */
function holdsTerminal(
	panel: PanelLeaf,
	presentationId: TerminalPresentationId | undefined,
): boolean {
	return (
		presentationId === undefined ||
		panelTerminalPresentations(panel).some((terminal) => terminal.presentationId === presentationId)
	);
}

/**
 * The changes that show the terminal the target names in its Panel, if it names one: a main
 * terminal shows its content with its drawer closed, and a child terminal opens its content's drawer
 * on that child.
 */
function terminalShownEvents(
	panel: PanelLeaf,
	{ panelId, presentationId, tabId }: Extract<WorkbenchClientTarget, { readonly kind: 'panel' }>,
): readonly PanelWorkspaceEvent[] {
	if (presentationId === undefined) return [];
	const main = panelTerminal(panel)?.primaryPresentation.presentationId === presentationId;
	return main
		? [
				{ contentId: presentationId, panelId, tabId, type: 'content-shown' },
				{ panelId, tabId, type: 'primary-terminal-shown' },
			]
		: [{ childPresentationId: presentationId, panelId, tabId, type: 'child-terminal-activated' }];
}

function panelTab(context: WorkbenchTerminalContext, tabId: string): TabPanelWorkspace | null {
	return (
		context.panelWorkspaceStore.getSnapshot().tabs.find((candidate) => candidate.tabId === tabId) ??
		null
	);
}

/** The file contents of the shown Workspace, in each of its Areas of Tabs. */
export function readWorkbenchShownFileContents(
	runtime: WorkbenchProjectWorkspaceRuntime,
): readonly string[] {
	const { activeLocation, workspaces } = runtime.getSnapshot();
	if (activeLocation.kind !== 'workspace') return [];
	const workspace = workspaces.find(({ id }) => id === activeLocation.workspaceId);
	if (workspace === undefined) return [];
	return listWorkspaceAreaContexts(workspace).flatMap((terminalContextId) =>
		(
			runtime.getTerminalContext(terminalContextId)?.panelWorkspaceStore.getSnapshot().tabs ?? []
		).flatMap(({ root }) =>
			collectPanelLeaves(root).flatMap(({ content }) =>
				content.kind === 'file' ? [content.contentId] : [],
			),
		),
	);
}

/**
 * The Tab each Area of Tabs of the shown Workspace shows, docked or floating, folded or in picture in
 * picture: the one the selection names first, then the others' in layout order, each once.
 */
export function readWorkbenchShownTabIds(
	runtime: WorkbenchProjectWorkspaceRuntime,
	selection: WorkbenchClientSelection,
): readonly string[] {
	const { activeLocation, workspaces } = runtime.getSnapshot();
	if (activeLocation.kind !== 'workspace') return [];
	const workspace = workspaces.find(({ id }) => id === activeLocation.workspaceId);
	const shown = selection.tabId === null ? [] : [selection.tabId];
	for (const terminalContextId of workspace === undefined
		? []
		: listWorkspaceAreaContexts(workspace)) {
		if (terminalContextId === selection.terminalContextId) continue;
		const tabId =
			runtime.getTerminalContext(terminalContextId)?.tabModel.getSnapshot().activeTabId ?? null;
		if (tabId !== null && !shown.includes(tabId)) shown.push(tabId);
	}
	return shown;
}

/** What the window shows in one Area of Tabs of a Workspace. */
export interface WorkbenchShownArea {
	/** Whether it floats over the layout rather than taking a place in it. */
	readonly floating: boolean;
	/** The Panel of the shown Tab with the Area's focus; null without one. */
	readonly focusedPanelId: string | null;
	/** The Panel filling the shown Tab; null for none. As in the TUI, a Tab of one Panel never counts. */
	readonly maximizedPanelId: string | null;
	/** The Tab it shows; null for an Area without Tabs. */
	readonly tabId: string | null;
	readonly terminalContextId: string;
	/** Each Panel of the shown Tab that shows a terminal, with that terminal: its main one or a child. */
	readonly terminals: readonly { readonly panelId: string; readonly presentationId: string }[];
}

/**
 * The Areas of Tabs of a Workspace as the window shows them, the docked ones in their layout order and
 * then the floating ones; null for a Workspace the window does not list.
 */
export function readWorkbenchShownAreas(
	runtime: WorkbenchProjectWorkspaceRuntime,
	workspaceId: string,
): readonly WorkbenchShownArea[] | null {
	const workspace = runtime.getSnapshot().workspaces.find(({ id }) => id === workspaceId);
	if (workspace === undefined) return null;
	const floating = new Set(workspace.floatingTerminalContextIds ?? []);
	return listWorkspaceAreaContexts(workspace).map((terminalContextId) => {
		const context = runtime.getTerminalContext(terminalContextId);
		const tabId = context?.tabModel.getSnapshot().activeTabId ?? null;
		const tab = context === null || tabId === null ? null : panelTab(context, tabId);
		const panels = tab === null ? [] : collectPanelLeaves(tab.root);
		return {
			floating: floating.has(terminalContextId),
			focusedPanelId: tab?.focusedPanelId ?? null,
			maximizedPanelId: panels.length > 1 ? (tab?.maximizedPanelId ?? null) : null,
			tabId,
			terminalContextId,
			terminals: panels.flatMap((panel) => {
				const presentationId = getDisplayedTerminal(panel)?.presentationId;
				return presentationId === undefined ? [] : [{ panelId: panel.id, presentationId }];
			}),
		};
	});
}
