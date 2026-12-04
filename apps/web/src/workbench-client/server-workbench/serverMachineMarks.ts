import type { WorkbenchPanelNode, WorkbenchSnapshot } from '@orchbee/workbench-client-protocol';

import type { MachineColor } from '../../machine-color';
import type { WorkbenchMachineMark, WorkbenchMachineMarks } from '../../workbench';

/** A saved machine, as the marks name it. */
interface MarkedMachine {
	readonly color: MachineColor;
	readonly label: string;
	readonly machine: string;
}

const LOCAL = 'local';

/**
 * The `@machine` mark each level of `snapshot` writes where remote nodes run, as the TUI reads the
 * same Snapshot: once `machines` holds a saved machine, every Workspace names its primary
 * Directory's machine, this computer as `here`, and a Workspace on a machine no longer saved names
 * it even while none is; a Tab names its machine where it differs from its
 * Workspace's; a main terminal where its machine differs from its Tab's, and a child terminal where
 * its machine differs from its main terminal's; an Agent row measures a main terminal against its
 * Workspace instead. A machine `machines` no longer holds is named by the start of its identity.
 */
export function serverMachineMarks(
	snapshot: WorkbenchSnapshot,
	machines: readonly MarkedMachine[],
	here: string,
): WorkbenchMachineMarks {
	const saved = new Map(machines.map((machine) => [machine.machine, machine]));
	const markOf = (placement: string): WorkbenchMachineMark => {
		if (placement === LOCAL) return { color: null, name: here };
		const machine = saved.get(placement);
		return machine === undefined
			? { color: null, name: placement.slice(0, 8) }
			: { color: machine.color, name: machine.label };
	};
	const { navigation } = snapshot;
	const directories = new Map(
		navigation.directories.map((directory) => [directory.directoryId, directory]),
	);
	const contexts = new Map<string, string>();
	const marks: {
		-readonly [Level in keyof WorkbenchMachineMarks]: Record<string, WorkbenchMachineMark>;
	} = { agents: {}, shown: {}, tabs: {}, terminals: {}, workspaces: {} };
	for (const workspace of navigation.workspaces) {
		const directory =
			workspace.primaryDirectoryId === null
				? undefined
				: directories.get(workspace.primaryDirectoryId);
		const machine = directory?.machine ?? LOCAL;
		contexts.set(workspace.terminalContextId, machine);
		if (machines.length > 0 || machine !== LOCAL) {
			marks.workspaces[workspace.workspaceId] = markOf(machine);
		}
	}
	const mark = (
		into: Record<string, WorkbenchMachineMark>,
		id: string,
		machine: string,
		above: string,
	): void => {
		if (machine !== above) into[id] = markOf(machine);
	};
	const terminalsIn = (node: WorkbenchPanelNode, workspace: string, tab: string): void => {
		if (node.kind === 'split') {
			for (const slot of node.children) terminalsIn(slot.node, workspace, tab);
			return;
		}
		const main = node.primaryPresentation.machine ?? workspace;
		const mainId = node.primaryPresentation.presentationId;
		mark(marks.terminals, mainId, main, tab);
		mark(marks.shown, mainId, main, tab);
		mark(marks.agents, mainId, main, workspace);
		for (const child of node.childPresentations) {
			const machine = child.machine ?? workspace;
			mark(marks.terminals, child.presentationId, machine, main);
			mark(marks.shown, child.presentationId, machine, tab);
			mark(marks.agents, child.presentationId, machine, main);
		}
	};
	for (const context of snapshot.terminalContexts) {
		const workspace = contexts.get(context.terminalContextId) ?? LOCAL;
		for (const tab of context.tabs) {
			const machine = tab.machine ?? workspace;
			mark(marks.tabs, tab.tabId, machine, workspace);
			terminalsIn(tab.root, workspace, machine);
		}
	}
	return marks;
}
