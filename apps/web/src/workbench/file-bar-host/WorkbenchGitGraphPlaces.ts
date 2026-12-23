import { filePathKey } from '../../file-session';
import type { GraphPlace, GraphPlaces } from '../../git-graph';
import type { WorkbenchWorkspace } from '../../project-workspace';
import type { WorkbenchWorkspaceAgentOverviewView } from '../types/workbench-agent-overview';
import { looseRulesOf } from './looseRulesOf';

type PlacedWorkspace = Pick<WorkbenchWorkspace, 'directory' | 'id' | 'name'>;
type PlacedAgents = Pick<WorkbenchWorkspaceAgentOverviewView, 'mainRows' | 'workspaceId'>;

/** Which graph asks: the repository, the machine that has it and the Workspace its tab belongs to. */
interface PlacedRepository {
	readonly machine: string;
	readonly repository: string;
	readonly workspaceId: string;
}

/** Where the window's Workspaces stand and which Agents work there, as Git graphs show it. */
export class WorkbenchGitGraphPlaces {
	#agents: readonly PlacedAgents[] = [];
	/** What each graph was given last, which it is given again until some of it changed. */
	readonly #given = new Map<string, { readonly places: GraphPlaces; readonly told: string }>();
	readonly #listeners = new Set<() => void>();
	readonly #machineOf: (workspaceId: string) => string;
	#workspaces: readonly PlacedWorkspace[] = [];

	constructor(machineOf: (workspaceId: string) => string) {
		this.#machineOf = machineOf;
	}

	setAgents(agents: readonly PlacedAgents[]): void {
		if (this.#agents === agents) return;
		this.#agents = agents;
		this.#notify();
	}

	setWorkspaces(workspaces: readonly PlacedWorkspace[]): void {
		if (this.#workspaces === workspaces) return;
		this.#workspaces = workspaces;
		this.#notify();
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	of({ machine, repository, workspaceId }: PlacedRepository): GraphPlaces {
		const rules = looseRulesOf(repository);
		const found = new Map<string, GraphPlace>();
		for (const { directory, id, name } of this.#workspaces) {
			if (directory === null || this.#machineOf(id) !== machine) continue;
			const key = filePathKey(directory.path, rules);
			const place = { agents: this.#agentsOf(id), here: id === workspaceId, name, workspaceId: id };
			const other = found.get(key);
			// Of several that stand in one folder, the graph's own shows, or else one with an Agent.
			if (other === undefined || place.here || (!other.here && other.agents.length === 0)) {
				found.set(key, place);
			}
		}
		const graph = JSON.stringify([machine, repository, workspaceId]);
		const told = JSON.stringify([...found]);
		const before = this.#given.get(graph);
		if (before?.told === told) return before.places;
		const places: GraphPlaces = {
			get: (path) => found.get(filePathKey(path, rules)),
			has: (path) => found.has(filePathKey(path, rules)),
		};
		this.#given.set(graph, { places, told });
		return places;
	}

	#agentsOf(workspaceId: string): GraphPlace['agents'] {
		const overview = this.#agents.find((each) => each.workspaceId === workspaceId);
		return (overview?.mainRows ?? []).flatMap(({ main }) =>
			main.kind === 'agent'
				? [
						{
							id: main.presentationId,
							label: main.accessibleLabel,
							look: { shape: main.status.shape, tone: main.status.tone },
						},
					]
				: [],
		);
	}

	#notify(): void {
		for (const listener of this.#listeners) listener();
	}
}
