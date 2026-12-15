import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import {
	createDefaultWorkbenchClientView,
	createWorkbenchClientView,
	type WorkbenchClientView,
	type WorkbenchPublication,
} from '../../../workbench';

/** What a visitor sees first of a scene. */
export interface DemoSceneView {
	/** The Tab each Workspace shows, by terminal context; its first Tab otherwise. */
	readonly activeTabs: ReadonlyMap<string, string>;
	readonly expandedProjectIds: readonly string[];
	/** The Panel with focus, by Tab; its first Panel otherwise. */
	readonly focusedPanels: ReadonlyMap<string, string>;
	/** The child terminal a Panel's drawer shows, by Panel; none otherwise. */
	readonly openChildren: ReadonlyMap<string, TerminalPresentationId>;
	readonly workspaceId: string;
}

/** This Client's first view of `publication`: the Workbench's default, as the scene chose it. */
export function viewDemoScene(
	publication: WorkbenchPublication,
	view: DemoSceneView,
): WorkbenchClientView {
	const base = createDefaultWorkbenchClientView(publication);
	return createWorkbenchClientView({
		activeLocation: { kind: 'workspace', workspaceId: view.workspaceId },
		expandedProjectIds: [...view.expandedProjectIds],
		recentsExpanded: base.recentsExpanded,
		terminalContexts: base.terminalContexts.map((context) => {
			const activeTabId =
				view.activeTabs.get(context.terminalContextId) ?? context.tabCollection.activeTabId;
			return {
				panelWorkspace: {
					tabs: context.panelWorkspace.tabs.map((tab) => ({
						...tab,
						focusedPanelId: view.focusedPanels.get(tab.tabId) ?? tab.focusedPanelId,
						panels: tab.panels.map((panel) => {
							const openChild = view.openChildren.get(panel.panelId);
							return openChild === undefined
								? panel
								: { ...panel, activeChildPresentationIds: [openChild] };
						}),
					})),
				},
				tabCollection: {
					...context.tabCollection,
					activeTabId,
					selectedTabIds: activeTabId === null ? [] : [activeTabId],
					selectionAnchorId: activeTabId,
				},
				terminalContextId: context.terminalContextId,
			};
		}),
	});
}
