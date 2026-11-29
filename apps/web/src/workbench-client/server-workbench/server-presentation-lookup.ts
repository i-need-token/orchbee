import type {
	WorkbenchPanelNode,
	WorkbenchPresentation,
	WorkbenchSnapshot,
} from '@orchbee/workbench-client-protocol';

/** A Presentation as this snapshot holds it, in whichever Tab and Panel it sits. */
export function findServerPresentation(
	snapshot: WorkbenchSnapshot,
	presentationId: string,
): WorkbenchPresentation | null {
	for (const context of snapshot.terminalContexts) {
		for (const tab of context.tabs) {
			const presentation = findInNode(tab.root, presentationId);
			if (presentation !== null) return presentation;
		}
	}
	return null;
}

/**
 * The machine whose remote node runs a Presentation's terminal, as its Workspace's Directory names
 * it; null when it runs on this computer or this snapshot holds no such Presentation.
 */
export function findServerPresentationMachine(
	snapshot: WorkbenchSnapshot,
	presentationId: string,
): string | null {
	const context = snapshot.terminalContexts.find((candidate) =>
		candidate.tabs.some((tab) => findInNode(tab.root, presentationId) !== null),
	);
	if (context === undefined) return null;
	const { directories, workspaces } = snapshot.navigation;
	const directoryId = workspaces.find(
		(workspace) => workspace.terminalContextId === context.terminalContextId,
	)?.primaryDirectoryId;
	if (directoryId === null || directoryId === undefined) return null;
	return directories.find((directory) => directory.directoryId === directoryId)?.machine ?? null;
}

function findInNode(
	node: WorkbenchPanelNode,
	presentationId: string,
): WorkbenchPresentation | null {
	if (node.kind === 'panel') {
		return (
			[node.primaryPresentation, ...node.childPresentations].find(
				(presentation) => presentation.presentationId === presentationId,
			) ?? null
		);
	}
	for (const slot of node.children) {
		const presentation = findInNode(slot.node, presentationId);
		if (presentation !== null) return presentation;
	}
	return null;
}
