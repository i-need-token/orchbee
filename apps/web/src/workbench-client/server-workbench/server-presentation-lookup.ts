import type {
	TerminalPresentationId,
	WorkbenchPanelNode,
	WorkbenchPresentation,
	WorkbenchSnapshot,
	WorkbenchTerminalContext,
} from '@orchbee/workbench-client-protocol';

/** This Session's terminals on a machine, which removing the machine stops. */
export interface ServerMachineTerminals {
	/** Whether the machine's node serves them now; those of one it cannot reach keep running there. */
	readonly reachable: boolean;
	readonly terminals: number;
}

/** What the Session's terminal runtime says of a Presentation's terminal. */
interface ServerMachineRuntime {
	/** The state of the machine the terminal runs on, or null while its node serves it. */
	getMachineSnapshot(presentationId: TerminalPresentationId): string | null;
	/** How a machine stopped the terminal for good, or null while none did. */
	getStopSnapshot(presentationId: TerminalPresentationId): object | null;
}

/** Every Presentation this snapshot holds, primary and child, in snapshot order. */
export function listServerPresentations(snapshot: WorkbenchSnapshot): WorkbenchPresentation[] {
	return snapshot.terminalContexts.flatMap(listContextPresentations);
}

/** Every Presentation of one Terminal Context, primary and child, in snapshot order. */
function listContextPresentations(context: WorkbenchTerminalContext): WorkbenchPresentation[] {
	const presentations: WorkbenchPresentation[] = [];
	const collect = (node: WorkbenchPanelNode): void => {
		if (node.kind === 'panel') {
			presentations.push(node.primaryPresentation, ...node.childPresentations);
			return;
		}
		for (const slot of node.children) collect(slot.node);
	};
	for (const tab of context.tabs) collect(tab.root);
	return presentations;
}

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

/**
 * This Session's terminals on `machine` in `snapshot`: each bound Presentation whose terminal runs
 * there, by its own machine or else its Workspace's, less those a machine stopped for good, as the
 * TUI counts them.
 */
export function countServerMachineTerminals(
	snapshot: WorkbenchSnapshot,
	machine: string,
	runtime: ServerMachineRuntime | undefined,
): ServerMachineTerminals {
	const { directories, workspaces } = snapshot.navigation;
	let terminals = 0;
	let reachable = true;
	for (const context of snapshot.terminalContexts) {
		const directoryId = workspaces.find(
			(workspace) => workspace.terminalContextId === context.terminalContextId,
		)?.primaryDirectoryId;
		const workspace =
			directories.find((directory) => directory.directoryId === directoryId)?.machine ?? null;
		for (const presentation of listContextPresentations(context)) {
			const { binding, presentationId } = presentation;
			if (binding === null || (presentation.machine ?? workspace) !== machine) continue;
			if ((runtime?.getStopSnapshot(presentationId) ?? null) !== null) continue;
			terminals += 1;
			if ((runtime?.getMachineSnapshot(presentationId) ?? null) !== null) reachable = false;
		}
	}
	return { reachable, terminals };
}
