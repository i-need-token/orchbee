import type { DemoTuiSidebarRow } from '../programs';
import { demoPanelsOf, type DemoWorld } from './demo-world';

/**
 * How many rows the terminal interface's Sidebar focus moves down, or up for a negative count, from
 * `from` to the main Agent row of the Panel whose main terminal is `to`, while the main Agent rows
 * `unfolded` names show their sub-Agent rows. The interface lists the Workspaces of a Project in
 * the Session's order, each Workspace's row followed by its main Agent rows, one for each Panel
 * where `agents` observes an Agent, in Tab and Panel order, and each of those by its sub-Agent rows
 * while it is unfolded. A Workspace with exactly one main Agent row lists none, its own row
 * standing for that one, as the interface's Sidebar starts. Null where it does not list both rows
 * under one Project.
 */
export function demoTuiSidebarMoves(
	world: DemoWorld,
	agents: ReadonlyMap<string, unknown>,
	from: DemoTuiSidebarRow,
	to: string,
	unfolded: ReadonlySet<string>,
): number | null {
	const home = world.workspaces.find((workspace) =>
		workspace.tabs.some((tab) =>
			demoPanelsOf(tab.root).some((panel) => panel.primary.presentationId === to),
		),
	);
	if (home === undefined) return null;
	const rows: string[] = [];
	for (const workspace of world.workspaces) {
		if (workspace.projectId !== home.projectId) continue;
		rows.push(`workspace:${workspace.workspaceId}`);
		const panels = workspace.tabs
			.flatMap((tab) => demoPanelsOf(tab.root))
			.map((panel) => ({
				main: panel.primary.presentationId,
				subs: panel.children.filter((child) => agents.has(child.presentationId)),
			}))
			.filter(({ main, subs }) => agents.has(main) || subs.length > 0);
		if (panels.length === 1) continue;
		for (const { main, subs } of panels) {
			rows.push(`agent:${main}`);
			if (unfolded.has(main)) rows.push(...subs.map((sub) => `sub:${sub.presentationId}`));
		}
	}
	const start = rows.indexOf(
		from.kind === 'workspace' ? `workspace:${from.workspaceId}` : `agent:${from.presentationId}`,
	);
	const end = rows.indexOf(`agent:${to}`);
	return start === -1 || end === -1 ? null : end - start;
}
