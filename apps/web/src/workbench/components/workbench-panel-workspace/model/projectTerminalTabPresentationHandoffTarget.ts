import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import {
	findPanel,
	getContentDisplayedTerminal,
	panelShownTerminal,
	type PanelLayoutNode,
	type PanelLeaf,
	type TabPanelWorkspace,
} from './panel-workspace-state';

/**
 * Projects the terminal identities that can contribute pixels to the current Tab layout: each shown
 * Panel's main terminal, and the child terminal its drawer shows over it.
 */
export function projectTerminalTabPresentationHandoffTarget(
	tab: TabPanelWorkspace | null,
	terminalSurfaceAvailable: boolean,
): readonly TerminalPresentationId[] {
	if (tab === null || !terminalSurfaceAvailable) return Object.freeze([]);
	if (tab.maximizedPanelId !== null) {
		const maximizedPanel = findPanel(tab.root, tab.maximizedPanelId);
		if (maximizedPanel !== null) return Object.freeze(panelPresentationIds(maximizedPanel));
	}

	const presentationIds: TerminalPresentationId[] = [];
	collectContributingPresentationIds(tab.root, presentationIds);
	return Object.freeze(presentationIds);
}

function collectContributingPresentationIds(
	node: PanelLayoutNode,
	presentationIds: TerminalPresentationId[],
): void {
	if (node.kind === 'panel') {
		presentationIds.push(...panelPresentationIds(node));
		return;
	}
	for (const child of node.children) {
		if (child.weight > 0) collectContributingPresentationIds(child.node, presentationIds);
	}
}

function panelPresentationIds(panel: PanelLeaf): readonly TerminalPresentationId[] {
	const content = panelShownTerminal(panel);
	if (content === null) return [];
	const main = content.primaryPresentation.presentationId;
	const shown = getContentDisplayedTerminal(content).presentationId;
	return shown === main ? [main] : [main, shown];
}
