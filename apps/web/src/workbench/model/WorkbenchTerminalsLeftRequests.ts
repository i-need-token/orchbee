/**
 * Requests to ask about restarting the terminals left on older Terminal Hosts, from a surface
 * beside the Workbench, as About › Updates does; the Workbench asks, so every surface asks the same
 * question.
 */
export class WorkbenchTerminalsLeftRequests {
	readonly #listeners = new Set<() => void>();

	/** Asks the Workbench to open the question; nothing happens while no terminal is left. */
	readonly request = (): void => {
		for (const listener of this.#listeners) listener();
	};

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};
}
