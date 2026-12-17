import {
	panelContent,
	panelTerminals,
	type WorkbenchPanelNode,
	type WorkbenchSnapshot,
} from '@orchbee/workbench-client-protocol';

import type { MachineColor } from '../../machine-color';
import type {
	WorkbenchMachineMark,
	WorkbenchMachineMarks,
	WorkbenchWorkspaceMachineMark,
} from '../../workbench';

/** A saved machine, as the marks name it. */
interface MarkedMachine {
	readonly color: MachineColor;
	readonly label: string;
	readonly machine: string;
	/** Its connection state, as Settings › Machines words it: `online`, `connecting` and others. */
	readonly state: string;
}

const LOCAL = 'local';

type NavigationWorkspace = WorkbenchSnapshot['navigation']['workspaces'][number];
type AreaNode = NonNullable<NavigationWorkspace['layout']>['root'];

/** A Workspace's Areas of Tabs, docked and floating; one without a layout has its own alone. */
function areaContexts(workspace: NavigationWorkspace): readonly string[] {
	const { layout } = workspace;
	if (layout === undefined) return [workspace.terminalContextId];
	const docked = (node: AreaNode): readonly string[] => {
		switch (node.kind) {
			case 'tabs':
				return [node.terminalContextId];
			case 'file-bar':
				return [];
			case 'split':
				return [...docked(node.children[0].node), ...docked(node.children[1].node)];
		}
	};
	return [
		...docked(layout.root),
		...(layout.floating ?? []).flatMap((area) =>
			area.kind === 'tabs' ? [area.terminalContextId] : [],
		),
	];
}

/** The states in which a saved machine counts as connected: online, or making its first connection. */
const CONNECTED_STATES: ReadonlySet<string> = new Set(['online', 'connecting']);
/**
 * The state of every saved machine while an Orchbee running as administrator keeps the machine
 * connections.
 */
const HUB_ELEVATED = 'hub-elevated';

/**
 * The `@machine` mark each level of `snapshot` writes where remote nodes run, as the TUI reads the
 * same Snapshot: a Workspace on another machine than this computer names its primary Directory's
 * machine and says whether that machine is disconnected, and whether an Orchbee running as
 * administrator keeps it so, while this computer's Workspaces name none; a Tab names its machine
 * where it differs from its Workspace's, this computer as `here`; a main terminal where its machine
 * differs from its Tab's, and a child terminal where its machine differs from its main terminal's;
 * an Agent row measures a main terminal against its Workspace instead; a web page, and a Tab that is
 * one page, name the page's machine unless both it and its Workspace are this computer. A machine
 * `machines` no longer holds is named by the start of its identity, and counts as disconnected only
 * once `catalogRead` says the saved machines were read. Each saved machine, and this computer, also
 * has a mark of its own.
 */
export function serverMachineMarks(
	snapshot: WorkbenchSnapshot,
	machines: readonly MarkedMachine[],
	here: string,
	catalogRead: boolean,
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
	const workspaces: Record<string, WorkbenchWorkspaceMachineMark> = {};
	const marks: {
		-readonly [Level in Exclude<keyof WorkbenchMachineMarks, 'machines' | 'workspaces'>]: Record<
			string,
			WorkbenchMachineMark
		>;
	} = { agents: {}, pages: {}, shown: {}, tabs: {}, terminals: {} };
	for (const workspace of navigation.workspaces) {
		const directory =
			workspace.primaryDirectoryId === null
				? undefined
				: directories.get(workspace.primaryDirectoryId);
		const machine = directory?.machine ?? LOCAL;
		for (const terminalContextId of areaContexts(workspace))
			contexts.set(terminalContextId, machine);
		if (machine !== LOCAL) {
			const state = saved.get(machine)?.state;
			workspaces[workspace.workspaceId] = {
				...markOf(machine),
				blocked: state === HUB_ELEVATED,
				disconnected: state === undefined ? catalogRead : !CONNECTED_STATES.has(state),
			};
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
		const content = panelContent(node);
		if (content.kind === 'web' && (content.machine !== LOCAL || workspace !== LOCAL)) {
			marks.pages[content.contentId] = markOf(content.machine);
		}
		for (const terminal of panelTerminals(node)) {
			const main = terminal.primaryPresentation.machine ?? workspace;
			const mainId = terminal.primaryPresentation.presentationId;
			mark(marks.terminals, mainId, main, tab);
			mark(marks.shown, mainId, main, tab);
			mark(marks.agents, mainId, main, workspace);
			for (const child of terminal.childPresentations) {
				const machine = child.machine ?? workspace;
				mark(marks.terminals, child.presentationId, machine, main);
				mark(marks.shown, child.presentationId, machine, tab);
				mark(marks.agents, child.presentationId, machine, main);
			}
		}
	};
	for (const context of snapshot.terminalContexts) {
		const workspace = contexts.get(context.terminalContextId) ?? LOCAL;
		for (const tab of context.tabs) {
			const machine = tab.machine ?? workspace;
			terminalsIn(tab.root, workspace, machine);
			// A Tab that is one page names the page's machine, by the page's rule.
			const page = tab.root.kind === 'panel' ? panelContent(tab.root) : null;
			if (page?.kind === 'web') {
				const pageMark = marks.pages[page.contentId];
				if (pageMark !== undefined) marks.tabs[tab.tabId] = pageMark;
			} else {
				mark(marks.tabs, tab.tabId, machine, workspace);
			}
		}
	}
	const known: Record<string, WorkbenchMachineMark> = { [LOCAL]: markOf(LOCAL) };
	for (const machine of saved.keys()) known[machine] = markOf(machine);
	return { ...marks, machines: known, workspaces };
}
