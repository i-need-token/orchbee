/** The notice the Workbench shows of the terminals left, and how many it names. */
export interface WorkbenchTerminalsLeftNotice {
	readonly count: number;
	readonly message: string;
}

/**
 * The terminals left on older Terminal Hosts, between the Workbench and a surface beside it, as
 * About › Updates is: the Workbench publishes the notice its status line shows, and the surface
 * asks it to show its list, so every surface says the same and opens the same list.
 */
export class WorkbenchTerminalsLeftChannel {
	#notice: WorkbenchTerminalsLeftNotice | null = null;
	readonly #noticeListeners = new Set<() => void>();
	readonly #showListeners = new Set<() => void>();

	/** The notice the Workbench shows; null while no terminal is left. */
	readonly getSnapshot = (): WorkbenchTerminalsLeftNotice | null => this.#notice;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#noticeListeners.add(listener);
		return () => {
			this.#noticeListeners.delete(listener);
		};
	};

	/** The Workbench's notice, or null once no terminal is left. */
	readonly publish = (notice: WorkbenchTerminalsLeftNotice | null): void => {
		const current = this.#notice;
		if (current?.count === notice?.count && current?.message === notice?.message) return;
		this.#notice = notice;
		for (const listener of this.#noticeListeners) listener();
	};

	/** Asks the Workbench to show its list; nothing happens while no terminal is left. */
	readonly show = (): void => {
		for (const listener of this.#showListeners) listener();
	};

	readonly subscribeShow = (listener: () => void): (() => void) => {
		this.#showListeners.add(listener);
		return () => {
			this.#showListeners.delete(listener);
		};
	};
}
