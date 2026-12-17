import { createMemoryHistory, type RouterHistory } from '@tanstack/react-router';

import type { WebApplicationRouting } from '../../application-routing';
import type {
	TerminalSettingsMachines,
	TerminalSettingsMachinesView,
} from '../../terminal-settings-surface';
import type {
	WorkbenchAgentNavigationInput,
	WorkbenchAgentNavigationSubscription,
	WorkbenchMachineConnections,
	WorkbenchMachineLevels,
	WorkbenchMachinePlacementRow,
	WorkbenchMachineRowEnd,
	WorkbenchOtherMachines,
	WorkbenchOtherMachinesSnapshot,
} from '../../workbench';
import {
	serverMachineLevels,
	serverMachineMarks,
	type ServerWorkbenchRuntime,
	type ServerWorkbenchSession,
} from '../../workbench-client';
import { machineConnections } from '../machines';
import { LOCAL_MACHINE } from './local-machine';

/** The Session on screen: its runtime and the routing drawn from it. */
export interface DesktopWorkbenchSurface {
	readonly agentNavigation: AgentNavigationRequests;
	readonly routing: WebApplicationRouting;
	readonly runtime: ServerWorkbenchRuntime;
	readonly session: ServerWorkbenchSession;
}

interface DesktopWorkbenchSurfacesOptions {
	readonly createRouting: (
		runtime: ServerWorkbenchRuntime,
		otherMachines: WorkbenchOtherMachines,
		history: RouterHistory,
		subscribeAgentNavigation: WorkbenchAgentNavigationSubscription,
	) => WebApplicationRouting;
	readonly local: {
		readonly runtime: ServerWorkbenchRuntime;
		readonly session: ServerWorkbenchSession;
	};
	readonly machines: TerminalSettingsMachines;
	readonly render: (surface: DesktopWorkbenchSurface) => void;
	/** Opens About, which checks for this computer's update unless one already waits there. */
	readonly updateThisComputer: () => void;
}

/** No Workspace runs on a deleted machine. */
const NO_WORKSPACES: readonly string[] = Object.freeze([]);

/** Before the saved machines are read: no level names its machine or changes it. */
const UNREAD: WorkbenchOtherMachinesSnapshot = {
	marks: null,
	placement: null,
	workspacesOnDeletedMachines: NO_WORKSPACES,
};

/**
 * This computer's Session on screen, and the saved machines its levels run on: the mark each level
 * writes after its title, every level's Change machine, the machines' connections, and the
 * Workspaces whose machine was deleted. A saved machine runs terminals of this Session and has no
 * Session of its own to show.
 */
export class DesktopWorkbenchSurfaces implements WorkbenchOtherMachines {
	readonly connections: WorkbenchMachineConnections;
	readonly #listeners = new Set<() => void>();
	readonly #options: DesktopWorkbenchSurfacesOptions;
	readonly #stops: (() => void)[] = [];
	#key = '';
	/** Ends the capacity reading a Change machine list holds open. */
	#releaseCapacity: (() => void) | null = null;
	#snapshot: WorkbenchOtherMachinesSnapshot = UNREAD;
	#surface: DesktopWorkbenchSurface | undefined;

	constructor(options: DesktopWorkbenchSurfacesOptions) {
		this.#options = options;
		this.connections = machineConnections(options.machines, options.updateThisComputer);
	}

	/** Shows this computer's Session and starts following the saved machines. */
	start(): void {
		const { local, machines } = this.#options;
		const agentNavigation = new AgentNavigationRequests();
		const routing = this.#options.createRouting(
			local.runtime,
			this,
			createMemoryHistory(),
			agentNavigation.subscribe,
		);
		const refresh = (): void => this.#refresh();
		this.#stops.push(machines.subscribe(refresh), local.session.subscribe(refresh));
		this.#surface = { agentNavigation, routing, runtime: local.runtime, session: local.session };
		this.#refresh();
		this.#options.render(this.#surface);
	}

	readonly getSnapshot = (): WorkbenchOtherMachinesSnapshot => this.#snapshot;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	/** Opens the Agent a tray selection resolves to now; one that is gone opens nothing. */
	openAgent(resolve: () => WorkbenchAgentNavigationInput | null): void {
		const agent = resolve();
		if (agent !== null) this.#surface?.agentNavigation.request(agent);
	}

	readonly watchCapacity = (watching: boolean): void => {
		if (watching) {
			this.#releaseCapacity ??= this.#options.machines.showCapacity();
		} else {
			this.#releaseCapacity?.();
			this.#releaseCapacity = null;
		}
	};

	dispose(): void {
		this.watchCapacity(false);
		for (const stop of this.#stops.splice(0)) stop();
		this.#surface?.routing.dispose();
		this.#surface = undefined;
		this.#listeners.clear();
	}

	#refresh(): void {
		const { local, machines } = this.#options;
		const view = machines.getSnapshot();
		let snapshot = UNREAD;
		if (view !== null) {
			const rows = view.machines;
			const { snapshot: session } = local.session;
			const levels = serverMachineLevels(session);
			const saved = new Set(rows.map((row) => row.machine));
			const unsaved = (machine: string): boolean =>
				machine !== LOCAL_MACHINE && !saved.has(machine);
			snapshot = {
				// The levels of this computer's Session name the machines they run on: a Workspace on
				// another machine than this computer, saying whether that machine is disconnected, and a
				// lower level where it differs from the one above.
				marks: serverMachineMarks(session, rows, view.placement.here, view.catalog === 'read'),
				// Every level changes the machine it runs on once a machine is saved, and also while one
				// runs on a machine no longer saved, so that it can leave that machine.
				placement:
					rows.length > 0 || anyLevelOn(levels, unsaved)
						? placementOf(view, view.placement, levels)
						: null,
				// Only a catalog read tells which machines are no longer saved.
				workspacesOnDeletedMachines:
					view.catalog === 'read'
						? Object.entries(levels.workspaces)
								.filter(([, machine]) => unsaved(machine))
								.map(([workspaceId]) => workspaceId)
						: NO_WORKSPACES,
			};
		}
		// Most publications change no name, membership or machine, so the window redraws only when
		// one does.
		const key = JSON.stringify(snapshot);
		if (key === this.#key) return;
		this.#key = key;
		this.#snapshot = snapshot;
		for (const listener of this.#listeners) listener();
	}
}

/** Holds the latest selection while the surface's Workbench is mounting. */
class AgentNavigationRequests {
	#navigate: ((input: WorkbenchAgentNavigationInput) => void) | undefined;
	#pending: WorkbenchAgentNavigationInput | undefined;

	readonly subscribe: WorkbenchAgentNavigationSubscription = (navigate) => {
		this.#navigate = navigate;
		const pending = this.#pending;
		this.#pending = undefined;
		if (pending !== undefined) navigate(pending);
		return () => {
			if (this.#navigate === navigate) this.#navigate = undefined;
		};
	};

	request(input: WorkbenchAgentNavigationInput): void {
		if (this.#navigate === undefined) this.#pending = input;
		else this.#navigate(input);
	}
}

/**
 * Change machine at every level of this computer's Session, as the TUI lists it: each machine's free
 * capacity while it is online, otherwise its state word, and no machine offered disabled, since a
 * Workspace's or a Tab's new terminals wait for one that connects and a terminal's change says how
 * to connect it.
 */
function placementOf(
	view: TerminalSettingsMachinesView,
	placement: TerminalSettingsMachinesView['placement'],
	levels: WorkbenchMachineLevels,
): NonNullable<WorkbenchOtherMachinesSnapshot['placement']> {
	const rows: WorkbenchMachinePlacementRow[] = [];
	for (const { machine } of placement.rows) {
		const saved =
			machine === null ? undefined : view.machines.find((row) => row.machine === machine);
		if (machine !== null && saved === undefined) continue;
		rows.push({
			address: saved?.address ?? null,
			end: endOf(saved, view.local),
			machine: machine ?? LOCAL_MACHINE,
			name: saved?.label ?? placement.labels.thisComputer,
		});
	}
	const {
		cpu,
		disk,
		find,
		manage,
		memory,
		newTerminals,
		noMatch,
		runsOn,
		terminals,
		title,
		worktree,
	} = placement.labels;
	return {
		labels: {
			cpu,
			disk,
			find,
			manage,
			memory,
			newTerminals,
			noMatch,
			runsOn,
			terminals,
			title,
			worktree,
		},
		levels,
		rows,
	};
}

/** Whether a Workspace, a Tab, a terminal or a web page is on a machine `machine` admits. */
function anyLevelOn(
	levels: WorkbenchMachineLevels,
	machine: (machine: string) => boolean,
): boolean {
	return [levels.workspaces, levels.tabs, levels.terminals, levels.pages].some((level) =>
		Object.values(level).some(machine),
	);
}

/**
 * What a row says after its name: what the machine has free while it is online, this computer
 * always, else its state word.
 */
function endOf(
	saved: TerminalSettingsMachinesView['machines'][number] | undefined,
	local: TerminalSettingsMachinesView['local'],
): WorkbenchMachineRowEnd {
	if (saved !== undefined && saved.state !== 'online') return { kind: 'state', word: saved.word };
	const { long, parts } = saved?.capacity ?? local;
	return { figures: parts, kind: 'figures', long };
}
