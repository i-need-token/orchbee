import type { WorkbenchWorkspaceAgentRowView } from '../types/workbench-agent-overview';
import { nameWorkbenchTerminals, type WorkbenchNamedTerminal } from './nameWorkbenchTerminals';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

const NO_AGENTS: ReadonlyMap<string, WorkbenchWorkspaceAgentRowView> = new Map();

/**
 * Every terminal by the name the person finds it by, for a view that names them while it shows: named
 * again once the layout changed or an Agent's row did.
 */
export class WorkbenchTerminalNames {
	#agentRows = NO_AGENTS;
	#layout: string | null = null;
	readonly #listeners = new Set<() => void>();
	#names: readonly WorkbenchNamedTerminal[] = [];
	readonly #runtime: WorkbenchProjectWorkspaceRuntime;

	constructor(runtime: WorkbenchProjectWorkspaceRuntime) {
		this.#runtime = runtime;
	}

	readonly getSnapshot = (): readonly WorkbenchNamedTerminal[] => {
		const layout = this.#runtime.getTerminalLayoutRevision();
		if (layout !== this.#layout) {
			this.#layout = layout;
			this.#names = nameWorkbenchTerminals(this.#runtime, this.#agentRows);
		}
		return this.#names;
	};

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		const stop = this.#runtime.subscribeTerminalTopology(listener);
		return () => {
			this.#listeners.delete(listener);
			stop();
		};
	};

	/** Takes the sidebar's Agent rows, by Presentation, whose titles name their terminals. */
	nameAgents(agentRows: ReadonlyMap<string, WorkbenchWorkspaceAgentRowView>): void {
		if (agentRows === this.#agentRows) return;
		this.#agentRows = agentRows;
		this.#layout = null;
		for (const listener of this.#listeners) listener();
	}
}
