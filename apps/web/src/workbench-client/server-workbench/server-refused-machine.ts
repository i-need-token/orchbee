import type { ActionResult } from '@orchbee/actions';
import {
	panelSoleTerminal,
	type WorkbenchPanelNode,
	type WorkbenchPresentation,
	type WorkbenchSnapshot,
} from '@orchbee/workbench-client-protocol';

const LOCAL = 'local';

/** The refusals of a machine that does not serve: one a person disconnected, or one not reached. */
const UNSERVED: ReadonlySet<string> = new Set(['machine-disconnected', 'no-compatible-worker']);

/**
 * `result` naming in its failure's details the machine a creation or a change needed, where the
 * Server refused it because that machine does not serve, so its notice names the machine as the
 * TUI's does. Any other result, and one that needed this computer, stays as it is.
 */
export function namingServerRefusedMachine<Output>(
	result: ActionResult<Output>,
	machine: string | null,
): ActionResult<Output> {
	if (
		machine === null ||
		machine === LOCAL ||
		result.kind !== 'failed' ||
		!UNSERVED.has(result.failure.code)
	) {
		return result;
	}
	return { failure: { code: result.failure.code, details: { machine } }, kind: 'failed' };
}

/** The machine a Terminal Context's Workspace runs on, and a new Tab there: its primary Directory's. */
export function findServerContextMachine(
	snapshot: WorkbenchSnapshot,
	terminalContextId: string,
): string {
	const { directories, workspaces } = snapshot.navigation;
	const directoryId = workspaces.find(
		(workspace) => workspace.terminalContextId === terminalContextId,
	)?.primaryDirectoryId;
	return directories.find((directory) => directory.directoryId === directoryId)?.machine ?? LOCAL;
}

/** The machine a split of a Tab runs on: the Tab's own, else its Workspace's. */
export function findServerSplitMachine(
	snapshot: WorkbenchSnapshot,
	terminalContextId: string,
	tabId: string,
): string {
	const tab = snapshot.terminalContexts
		.find((context) => context.terminalContextId === terminalContextId)
		?.tabs.find((candidate) => candidate.tabId === tabId);
	return tab?.machine ?? findServerContextMachine(snapshot, terminalContextId);
}

/** The machine a new child terminal of a Panel runs on: its main terminal's, else its Workspace's. */
export function findServerChildTerminalMachine(
	snapshot: WorkbenchSnapshot,
	terminalContextId: string,
	tabId: string,
	panelId: string,
): string {
	const tab = snapshot.terminalContexts
		.find((context) => context.terminalContextId === terminalContextId)
		?.tabs.find((candidate) => candidate.tabId === tabId);
	const main = tab === undefined ? null : mainPresentation(tab.root, panelId);
	return main?.machine ?? findServerContextMachine(snapshot, terminalContextId);
}

function mainPresentation(node: WorkbenchPanelNode, panelId: string): WorkbenchPresentation | null {
	if (node.kind === 'panel') {
		return node.panelId === panelId ? (panelSoleTerminal(node)?.primaryPresentation ?? null) : null;
	}
	for (const slot of node.children) {
		const found = mainPresentation(slot.node, panelId);
		if (found !== null) return found;
	}
	return null;
}
