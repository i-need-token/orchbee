import type { WorkbenchWorkspaceAgentRowView } from '../types/workbench-agent-overview';
import {
	collectWorkbenchTerminalDestinations,
	type WorkbenchAgentDestination,
} from './project-workbench-agent-overview';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

/** A terminal, where it is and what the person finds it by. */
export interface WorkbenchNamedTerminal {
	/** Its Agent as its sidebar row shows it; null for a terminal that runs none. */
	readonly agent: WorkbenchWorkspaceAgentRowView | null;
	readonly destination: WorkbenchAgentDestination;
	/**
	 * An Agent's title, else the Agent, as its sidebar row names it; else the Tab's name when it is the
	 * Tab's only terminal, as the Tab strip shows it; else the terminal's own, as its Panel names it.
	 */
	readonly name: string;
}

/** Every terminal of every Workspace by the name the person finds it by, in the sidebar's order. */
export function nameWorkbenchTerminals(
	runtime: WorkbenchProjectWorkspaceRuntime,
	agentRows: ReadonlyMap<string, WorkbenchWorkspaceAgentRowView>,
): readonly WorkbenchNamedTerminal[] {
	const destinations = collectWorkbenchTerminalDestinations(runtime);
	const tabKey = ({ tabId, terminalContextId }: WorkbenchAgentDestination): string =>
		`${terminalContextId} ${tabId}`;
	const perTab = new Map<string, number>();
	for (const destination of destinations) {
		perTab.set(tabKey(destination), (perTab.get(tabKey(destination)) ?? 0) + 1);
	}
	return destinations.map((destination) => {
		const agent = agentRows.get(destination.presentationId) ?? null;
		let name = perTab.get(tabKey(destination)) === 1 ? destination.tabTitle : '';
		if (agent !== null) name = agent.titleLabel === '' ? agent.agentLabel : agent.titleLabel;
		return { agent, destination, name: name === '' ? destination.terminalTitle : name };
	});
}
