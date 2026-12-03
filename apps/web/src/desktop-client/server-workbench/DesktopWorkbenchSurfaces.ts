import type { WorkbenchSnapshot } from '@orchbee/workbench-client-protocol';
import { createMemoryHistory, type RouterHistory } from '@tanstack/react-router';

import type { WebApplicationRouting } from '../../application-routing';
import type {
	TerminalSettingsMachines,
	TerminalSettingsMachinesView,
} from '../../terminal-settings-surface';
import type {
	WorkbenchAgentNavigationInput,
	WorkbenchAgentNavigationSubscription,
	WorkbenchMachinePlacementRow,
	WorkbenchOtherMachines,
	WorkbenchOtherMachinesSnapshot,
} from '../../workbench';
import {
	serverMachineLevels,
	serverMachineMarks,
	type ServerWorkbenchRuntime,
	type ServerWorkbenchSession,
} from '../../workbench-client';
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
}

/**
 * This computer's Session on screen, and the saved machines its levels run on: where remote nodes
 * run, the mark each level writes after its title and every level's Change machine. A saved machine
 * runs terminals of this Session and has no Session of its own to show.
 */
export class DesktopWorkbenchSurfaces implements WorkbenchOtherMachines {
	readonly #listeners = new Set<() => void>();
	readonly #options: DesktopWorkbenchSurfacesOptions;
	readonly #stops: (() => void)[] = [];
	#key = '';
	/** Ends the capacity reading a Change machine list holds open. */
	#releaseCapacity: (() => void) | null = null;
	#snapshot: WorkbenchOtherMachinesSnapshot = { marks: null, placement: null };
	#surface: DesktopWorkbenchSurface | undefined;

	constructor(options: DesktopWorkbenchSurfacesOptions) {
		this.#options = options;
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
		const rows = view?.machines ?? [];
		// Where remote nodes run, the levels of this computer's Session name the machines they run on:
		// every Workspace once a machine is saved, a lower level where it differs from the one above.
		const marks =
			view === null || view.placement === null
				? null
				: serverMachineMarks(local.session.snapshot, rows, view.placement.here);
		// There, once a machine is saved, every level changes the machine it runs on.
		const placement =
			view === null || view.placement === null || rows.length === 0
				? null
				: placementOf(view, view.placement, local.session.snapshot);
		// Most publications change no name, membership or machine, so the window redraws only when
		// one does.
		const key = JSON.stringify({ marks, placement });
		if (key === this.#key) return;
		this.#key = key;
		this.#snapshot = { marks, placement };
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
 * Change machine at every level of this computer's Session where remote nodes run, as the TUI lists
 * it: each machine's free capacity while it is online, otherwise its state word, and no machine
 * offered disabled, since a Workspace's or a Tab's new terminals wait for one that connects and a
 * terminal's change says how to connect it.
 */
function placementOf(
	view: TerminalSettingsMachinesView,
	placement: NonNullable<TerminalSettingsMachinesView['placement']>,
	snapshot: WorkbenchSnapshot,
): NonNullable<WorkbenchOtherMachinesSnapshot['placement']> {
	const rows: WorkbenchMachinePlacementRow[] = [];
	for (const { machine } of placement.rows) {
		const saved =
			machine === null ? undefined : view.machines.find((row) => row.machine === machine);
		if (machine !== null && saved === undefined) continue;
		rows.push({
			address: saved?.address ?? null,
			counted: saved === undefined || saved.state === 'online',
			machine: machine ?? LOCAL_MACHINE,
			name: saved?.label ?? placement.labels.thisComputer,
			trailing: saved === undefined ? view.local.summary : trailingOf(saved),
		});
	}
	const { find, manage, newTerminals, noMatch, note, runsOn, title, worktree } = placement.labels;
	return {
		labels: { find, manage, newTerminals, noMatch, note, runsOn, title, worktree },
		levels: serverMachineLevels(snapshot),
		rows,
	};
}

/** What a saved machine's row ends with: its free capacity while it is online, else its state word. */
function trailingOf(machine: TerminalSettingsMachinesView['machines'][number]): string {
	if (machine.state !== 'online') return machine.word;
	return machine.capacity.summary;
}
