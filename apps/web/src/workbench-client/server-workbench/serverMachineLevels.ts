import {
	panelContent,
	panelPresentations,
	type WorkbenchPanelNode,
	type WorkbenchSnapshot,
	workspaceTerminalContexts,
} from '@orchbee/workbench-client-protocol';

import type { WorkbenchMachineLevels } from '../../workbench';

const LOCAL = 'local';

/**
 * The machine each level of `snapshot` runs on, as the TUI reads the same Snapshot: a Workspace its
 * primary Directory's, this computer without one; a Tab and a terminal their own, else their
 * Workspace's; a web page its own. Beside them, how many of the Session's terminals run on each
 * machine: every terminal a Presentation shows.
 */
export function serverMachineLevels(snapshot: WorkbenchSnapshot): WorkbenchMachineLevels {
	const { navigation } = snapshot;
	const directories = new Map(
		navigation.directories.map((directory) => [directory.directoryId, directory]),
	);
	const contexts = new Map<string, string>();
	const workspaces: Record<string, string> = {};
	const tabs: Record<string, string> = {};
	const terminals: Record<string, string> = {};
	const pages: Record<string, string> = {};
	const counts: Record<string, number> = {};
	for (const workspace of navigation.workspaces) {
		const directory =
			workspace.primaryDirectoryId === null
				? undefined
				: directories.get(workspace.primaryDirectoryId);
		const machine = directory?.machine ?? LOCAL;
		for (const terminalContextId of workspaceTerminalContexts(workspace)) {
			contexts.set(terminalContextId, machine);
		}
		workspaces[workspace.workspaceId] = machine;
	}
	const terminalsIn = (node: WorkbenchPanelNode, workspace: string): void => {
		if (node.kind === 'split') {
			for (const slot of node.children) terminalsIn(slot.node, workspace);
			return;
		}
		const content = panelContent(node);
		if (content.kind === 'web') pages[content.contentId] = content.machine;
		for (const presentation of panelPresentations(node)) {
			const machine = presentation.machine ?? workspace;
			terminals[presentation.presentationId] = machine;
			if (presentation.binding !== null) counts[machine] = (counts[machine] ?? 0) + 1;
		}
	};
	for (const context of snapshot.terminalContexts) {
		const workspace = contexts.get(context.terminalContextId) ?? LOCAL;
		for (const tab of context.tabs) {
			tabs[tab.tabId] = tab.machine ?? workspace;
			terminalsIn(tab.root, workspace);
		}
	}
	return { counts, pages, tabs, terminals, workspaces };
}
