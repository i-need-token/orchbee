import { parseWorkbenchResponse, type WorkbenchSnapshot } from '@orchbee/workbench-client-protocol';

import type {
	DemoWorld,
	DemoWorldNode,
	DemoWorldPresentation,
	DemoWorldTab,
	DemoWorldWorkspace,
} from './demo-world';

/** Every demo terminal runs the login shell first, as a new terminal does; Agents start inside it. */
const LAUNCH_PROGRAM = 'zsh';

function presentation(world: DemoWorld, shown: DemoWorldPresentation): Record<string, unknown> {
	return {
		binding: { terminalId: shown.terminalId, workerId: world.workerId },
		customLabel: shown.customLabel,
		label: shown.label,
		launchProgram: shown.machine?.shell ?? LAUNCH_PROGRAM,
		...(shown.machine === undefined ? {} : { machine: shown.machine.machine }),
		presentationId: shown.presentationId,
	};
}

function node(world: DemoWorld, shown: DemoWorldNode): Record<string, unknown> {
	if (shown.kind === 'panel') {
		return {
			childPresentations: shown.children.map((child) => presentation(world, child)),
			kind: 'panel',
			panelId: shown.panelId,
			primaryPresentation: presentation(world, shown.primary),
		};
	}
	return {
		children: [
			{ node: node(world, shown.first.node), slotId: shown.first.slotId },
			{ node: node(world, shown.second.node), slotId: shown.second.slotId },
		],
		kind: 'split',
		orientation: shown.orientation,
		ratio: shown.ratio,
		splitId: shown.splitId,
	};
}

function tab(world: DemoWorld, shown: DemoWorldTab, position: number): Record<string, unknown> {
	return {
		...(shown.label === null ? { automaticLabel: true } : {}),
		groupId: null,
		label: shown.label ?? `${position + 1}`,
		...(shown.machine === undefined ? {} : { machine: shown.machine.machine }),
		pinned: false,
		root: node(world, shown.root),
		tabId: shown.tabId,
	};
}

/** The directory a Workspace's first terminal stands in, which its Project's folders show. */
function terminalDirectory(workspace: DemoWorldWorkspace): string | undefined {
	const [first] = workspace.tabs;
	if (first === undefined) return undefined;
	let shown: DemoWorldNode = first.root;
	while (shown.kind === 'split') shown = shown.first.node;
	const directory = shown.primary.directory;
	return directory === workspace.path ? undefined : directory;
}

function byIdentifier<Item>(identify: (item: Item) => string): (left: Item, right: Item) => number {
	return (left, right) => {
		const a = identify(left);
		const b = identify(right);
		if (a === b) return 0;
		return a < b ? -1 : 1;
	};
}

/**
 * What the Server would publish for the simulated Session at `revision`, parsed as a Client parses
 * a Server's snapshot, so the demo can only describe a Workbench the protocol admits. Lists are in
 * identifier order, and the display order travels beside them, as the Server sends them.
 */
export function buildDemoSnapshot(world: DemoWorld, revision: number): WorkbenchSnapshot {
	const workspaces = [...world.workspaces].sort(byIdentifier((each) => each.workspaceId));
	const projects = [...world.projects].sort(byIdentifier((each) => each.projectId));
	const response = parseWorkbenchResponse({
		kind: 'workbench.snapshot.result',
		outcome: {
			kind: 'available',
			snapshot: {
				kind: 'workbench.snapshot',
				navigation: {
					directories: workspaces.map((workspace) => ({
						directoryId: workspace.directoryId,
						path: workspace.path,
						workerId: world.workerId,
					})),
					projectOrder: world.projects.map((project) => project.projectId),
					projects: projects.map((project) => ({
						label: project.label,
						projectId: project.projectId,
					})),
					workspaceOrder: world.workspaces.map((workspace) => workspace.workspaceId),
					workspaces: workspaces.map((workspace) => {
						const directory = terminalDirectory(workspace);
						return {
							label: workspace.label,
							primaryDirectoryId: workspace.directoryId,
							projectId: workspace.projectId,
							terminalContextId: workspace.terminalContextId,
							...(directory === undefined ? {} : { terminalDirectory: directory }),
							workspaceId: workspace.workspaceId,
						};
					}),
				},
				protocolVersion: 1,
				revision: `${revision}`,
				sessionId: world.sessionId,
				terminalContexts: [...world.workspaces]
					.sort(byIdentifier((each) => each.terminalContextId))
					.map((workspace) => ({
						groups: [],
						tabs: workspace.tabs.map((each, position) => tab(world, each, position)),
						terminalContextId: workspace.terminalContextId,
					})),
			},
		},
		protocolVersion: 1,
		requestId: world.sessionId,
	});
	if (response.kind !== 'workbench.snapshot.result' || response.outcome.kind !== 'available') {
		throw new Error('The simulated Session described a snapshot the protocol does not admit.');
	}
	return response.outcome.snapshot;
}
