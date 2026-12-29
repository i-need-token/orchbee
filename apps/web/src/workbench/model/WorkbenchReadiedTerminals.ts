/** How long a terminal stands ready for an exit that does not come. */
const STANDS_MS = 4000;
/** How long what has the Agent exit waits at most until its terminal is ready. */
const WAITS_MS = 500;
/**
 * How long the terminal may take, once it stands no more, to have its usual size again and what the
 * Agent draws for that.
 */
const SETTLES_MS = 800;

interface ReadiedTerminal {
	/** Settles once the terminal is ready, or stands no more. */
	readonly ready: Promise<void>;
	readonly settle: () => void;
	/** Whether it stands beneath the conversation, and not only goes back to its usual size. */
	stands: boolean;
	timer: ReturnType<typeof setTimeout>;
}

/**
 * The terminals that stand ready beneath their Agents' conversations while the person has the Agent
 * exit. An Agent draws its conversation for the size its terminal has, and nothing draws it again
 * once the Agent is gone, so the terminal has the size of its Panel before the Agent exits, and the
 * Panel shows it at once then. Where the exit does not come, the terminal stands there no more after
 * a while.
 */
export class WorkbenchReadiedTerminals {
	readonly #listeners = new Set<() => void>();
	readonly #terminals = new Map<string, ReadiedTerminal>();

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Whether the Panel of this terminal has it stand beneath the conversation. */
	stands(presentationId: string): boolean {
		return this.#terminals.get(presentationId)?.stands === true;
	}

	/** Whether the terminal has another size than the one the conversation reads its Agent's screen at. */
	isResized(presentationId: string): boolean {
		return this.#terminals.has(presentationId);
	}

	/**
	 * Has the terminal stand ready from now on; settles once it is ready, or after as long as what has
	 * the Agent exit may wait for that.
	 */
	ready(presentationId: string): Promise<void> {
		let terminal = this.#terminals.get(presentationId);
		if (terminal !== undefined) clearTimeout(terminal.timer);
		const timer = setTimeout(() => this.end(presentationId), STANDS_MS);
		if (terminal?.stands === true) terminal.timer = timer;
		else {
			let settle = (): void => undefined;
			const ready = new Promise<void>((resolve) => {
				settle = resolve;
			});
			terminal = { ready, settle, stands: true, timer };
			this.#terminals.set(presentationId, terminal);
			this.#changed();
		}
		const waited = new Promise<void>((resolve) => {
			setTimeout(resolve, WAITS_MS);
		});
		return Promise.race([terminal.ready, waited]);
	}

	/** The Panel has the terminal there at its size, with what the Agent drew for that. */
	isReady(presentationId: string): void {
		this.#terminals.get(presentationId)?.settle();
	}

	/** The Agent is gone, or the person goes on with it. */
	end(presentationId: string): void {
		const terminal = this.#terminals.get(presentationId);
		if (terminal?.stands !== true) return;
		clearTimeout(terminal.timer);
		terminal.stands = false;
		terminal.settle();
		terminal.timer = setTimeout(() => {
			this.#terminals.delete(presentationId);
			this.#changed();
		}, SETTLES_MS);
		this.#changed();
	}

	clear(): void {
		for (const { settle, timer } of this.#terminals.values()) {
			clearTimeout(timer);
			settle();
		}
		this.#terminals.clear();
	}

	#changed(): void {
		for (const listener of this.#listeners) listener();
	}
}
