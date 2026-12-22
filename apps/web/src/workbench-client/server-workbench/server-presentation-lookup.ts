import {
	panelPresentations,
	type TerminalPresentationId,
	type WorkbenchPanelNode,
	type WorkbenchPresentation,
	type WorkbenchSnapshot,
	type WorkbenchTerminalContext,
	workspaceTerminalContexts,
} from '@orchbee/workbench-client-protocol';

const LOCAL = 'local';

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
			presentations.push(...panelPresentations(node));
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
 * The machine whose remote node runs a Presentation's terminal: its own machine, else its
 * Workspace's, as the Workspace's Directory names it; null when it runs on this computer or this
 * snapshot holds no such Presentation.
 */
export function findServerPresentationMachine(
	snapshot: WorkbenchSnapshot,
	presentationId: string,
): string | null {
	for (const context of snapshot.terminalContexts) {
		for (const tab of context.tabs) {
			const presentation = findInNode(tab.root, presentationId);
			if (presentation === null) continue;
			const machine = placementOf(snapshot, context, presentation);
			return machine === LOCAL ? null : machine;
		}
	}
	return null;
}

/** Where a Presentation's terminal runs, or, for a draft, where its Agent starts. */
function placementOf(
	snapshot: WorkbenchSnapshot,
	context: WorkbenchTerminalContext,
	{ agentDraft, machine }: WorkbenchPresentation,
): string {
	return (
		agentDraft?.machine ?? machine ?? findServerContextMachine(snapshot, context.terminalContextId)
	);
}

/**
 * The machine that runs a Presentation's terminal, `local` for this computer: its own machine, else
 * its Workspace's, and for a draft the one it starts on; null when this snapshot holds no such
 * Presentation.
 */
export function findServerPresentationPlacement(
	snapshot: WorkbenchSnapshot,
	presentationId: string,
): string | null {
	for (const context of snapshot.terminalContexts) {
		for (const tab of context.tabs) {
			const presentation = findInNode(tab.root, presentationId);
			if (presentation !== null) return placementOf(snapshot, context, presentation);
		}
	}
	return null;
}

/**
 * The machine the Workspace that holds a Terminal Context runs on, and a new Tab there: its primary
 * Directory's; `local`, this computer, without one.
 */
export function findServerContextMachine(
	snapshot: WorkbenchSnapshot,
	terminalContextId: string,
): string {
	const { directories, workspaces } = snapshot.navigation;
	const directoryId = workspaces.find((workspace) =>
		workspaceTerminalContexts(workspace).some((identity) => identity === terminalContextId),
	)?.primaryDirectoryId;
	return directories.find((directory) => directory.directoryId === directoryId)?.machine ?? LOCAL;
}

function findInNode(
	node: WorkbenchPanelNode,
	presentationId: string,
): WorkbenchPresentation | null {
	if (node.kind === 'panel') {
		return (
			panelPresentations(node).find(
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
 * there, by its own machine or else its Workspace's, less those whose terminal never started and
 * those a machine stopped for good, as the TUI counts them.
 */
export function countServerMachineTerminals(
	snapshot: WorkbenchSnapshot,
	machine: string,
	runtime: ServerMachineRuntime | undefined,
): ServerMachineTerminals {
	let terminals = 0;
	let reachable = true;
	for (const context of snapshot.terminalContexts) {
		const workspace = findServerContextMachine(snapshot, context.terminalContextId);
		for (const presentation of listContextPresentations(context)) {
			const { binding, launchFailure, presentationId } = presentation;
			if (binding === null || launchFailure !== undefined) continue;
			if ((presentation.machine ?? workspace) !== machine) continue;
			if ((runtime?.getStopSnapshot(presentationId) ?? null) !== null) continue;
			terminals += 1;
			if ((runtime?.getMachineSnapshot(presentationId) ?? null) !== null) reachable = false;
		}
	}
	return { reachable, terminals };
}
