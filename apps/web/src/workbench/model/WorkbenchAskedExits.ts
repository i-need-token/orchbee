import type { LiveInterfaceIntent, LiveInterfaceReading } from '../../agent-conversation-live';

/** How long an Agent may take to be gone once the person had it exit. */
const EXITS_MS = 15_000;

/** The names of the command that has Antigravity CLI exit. */
const EXIT_COMMANDS: ReadonlySet<string> = new Set(['exit', 'quit']);

/**
 * Whether `intent` has the Agent whose screen reads as `reading` exit, or may do so, as each Ctrl+C may
 * be the one that does; null for one that says nothing of that.
 */
function asksToExit(
	intent: LiveInterfaceIntent,
	reading: LiveInterfaceReading | null,
): boolean | null {
	switch (intent.kind) {
		case 'control-c':
			return true;
		// The person's next key, which may come while the Agent exits.
		case 'disarm-exit':
			return null;
		case 'command':
			return EXIT_COMMANDS.has(intent.name);
		case 'trust': {
			if (reading?.kind !== 'read' || reading.surface.kind !== 'trust') return false;
			const chosen = reading.surface.options.find(({ label }) => label === intent.label);
			return chosen?.meaning === 'exit';
		}
		default:
			return false;
	}
}

/**
 * When the person last had the Agent of each terminal exit from its conversation, which tells an exit
 * they asked for from one the Agent came to by itself.
 */
export class WorkbenchAskedExits {
	readonly #asked = new Map<string, number>();

	/**
	 * Takes what goes to the Agent in this terminal for the person, whose screen reads as `reading`;
	 * whether it has the Agent exit, or may do so.
	 */
	goes(
		presentationId: string,
		intent: LiveInterfaceIntent,
		reading: LiveInterfaceReading | null,
	): boolean {
		const asks = asksToExit(intent, reading);
		if (asks === true) this.#asked.set(presentationId, Date.now());
		else if (asks === false) this.#asked.delete(presentationId);
		return asks === true;
	}

	/** Whether the Agent that is gone from this terminal now is so because the person had it exit. */
	has(presentationId: string): boolean {
		const at = this.#asked.get(presentationId);
		return at !== undefined && Date.now() - at < EXITS_MS;
	}

	clear(): void {
		this.#asked.clear();
	}
}
