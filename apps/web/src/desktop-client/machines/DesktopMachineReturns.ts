import type { TerminalSettingsMachines } from '../../terminal-settings-surface';
import type { ServerMachineReturns } from '../../workbench-client';

type MachinesView = Pick<TerminalSettingsMachines, 'getSnapshot' | 'subscribe'>;

/**
 * How often each saved machine came back online while the window showed it, from the machines
 * process's views: a machine that connects, whatever it was before, comes back once; one first seen
 * online does not.
 */
export class DesktopMachineReturns implements ServerMachineReturns {
	readonly #listeners = new Set<() => void>();
	readonly #returns = new Map<string, number>();
	readonly #states = new Map<string, string>();

	constructor(machines: MachinesView) {
		this.#note(machines);
		machines.subscribe(() => {
			if (!this.#note(machines)) return;
			for (const listener of this.#listeners) listener();
		});
	}

	returnsOf(machine: string): number {
		return this.#returns.get(machine) ?? 0;
	}

	subscribe(listener: () => void): () => void {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	}

	/** Takes the machines' states as they are now, and answers whether one came back. */
	#note(machines: MachinesView): boolean {
		let returned = false;
		for (const { machine, state } of machines.getSnapshot()?.machines ?? []) {
			const before = this.#states.get(machine);
			this.#states.set(machine, state);
			if (before === undefined || before === state || state !== 'online') continue;
			this.#returns.set(machine, this.returnsOf(machine) + 1);
			returned = true;
		}
		return returned;
	}
}
