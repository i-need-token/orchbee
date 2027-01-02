import type { WorkbenchPanelTerminal } from '../../workbench';
import {
	panelPresentations,
	type TerminalPresentationId,
	type WorkbenchPanelNode,
	type WorkbenchPresentation,
	type WorkbenchSnapshot,
	workspaceTerminalContexts,
} from '@orchbee/workbench-client-protocol';

type SnapshotPanel = Extract<WorkbenchPanelNode, { readonly kind: 'panel' }>;

function panelsOf(node: WorkbenchPanelNode): readonly SnapshotPanel[] {
	return node.kind === 'panel' ? [node] : node.children.flatMap((child) => panelsOf(child.node));
}

function findShown(
	snapshot: WorkbenchSnapshot,
	workspaceId: string,
	shown: WorkbenchPanelTerminal,
): { readonly panel: SnapshotPanel; readonly presentation: WorkbenchPresentation } | null {
	const workspace = snapshot.navigation.workspaces.find(
		(candidate) => candidate.workspaceId === workspaceId,
	);
	const areas = new Set(workspace === undefined ? [] : workspaceTerminalContexts(workspace));
	const panel = snapshot.terminalContexts
		.filter(({ terminalContextId }) => areas.has(terminalContextId))
		.flatMap(({ tabs }) => tabs.flatMap((tab) => panelsOf(tab.root)))
		.find((candidate) => candidate.panelId === shown.panelId);
	const presentation = (panel === undefined ? [] : panelPresentations(panel)).find(
		(candidate) => candidate.presentationId === shown.presentationId,
	);
	return panel === undefined || presentation === undefined ? null : { panel, presentation };
}

/**
 * The Panel and the terminal shown in it as the Workspace holds them now, in any of its Areas, so a
 * read names only what the Server can answer for; null once the Workspace holds neither.
 */
export function shownPanelTerminal(
	snapshot: WorkbenchSnapshot,
	workspaceId: string,
	shown: WorkbenchPanelTerminal,
): {
	readonly panelId: SnapshotPanel['panelId'];
	readonly presentationId: TerminalPresentationId;
} | null {
	const found = findShown(snapshot, workspaceId, shown);
	return found === null
		? null
		: { panelId: found.panel.panelId, presentationId: found.presentation.presentationId };
}

/** Whether the terminal shown in the Panel runs on another machine than its Workspace's. */
export function shownPanelTerminalIsElsewhere(
	snapshot: WorkbenchSnapshot,
	workspaceId: string,
	shown: WorkbenchPanelTerminal,
): boolean {
	return findShown(snapshot, workspaceId, shown)?.presentation.machine !== undefined;
}
