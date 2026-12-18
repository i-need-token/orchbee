import type { LiveInterfaceReading, LiveUnreadScreen } from './agent-conversation-live-contract';

/** How long a screen reads as one the Session cannot read before it counts: a redraw reads so briefly. */
const SETTLE_MS = 600;
/** How soon after the person's command went in a screen that came counts as one it opened. */
const OPENS_WITHIN_MS = 5000;

/**
 * Whether the Agent shows a screen the Session cannot read, which only the terminal shows, and the
 * command the person sent from the conversation that opened it. A screen that reads so only for a
 * moment, as while the Agent draws, does not count: one counts once it stays so a little while, and
 * is over once the screen reads again. A command opened it where it came soon after the command went
 * in, not before.
 */
export class LiveUnreadWatch {
	readonly #changed: () => void;
	/** The person's last command and when it went in, until a screen it opened counts. */
	#command: { readonly line: string; readonly at: number } | null = null;
	#settling: ReturnType<typeof setTimeout> | null = null;
	#shown: LiveUnreadScreen | null = null;

	constructor(changed: () => void) {
		this.#changed = changed;
	}

	/** The screen the Agent shows that the Session cannot read; null while it shows none. */
	current(): LiveUnreadScreen | null {
		return this.#shown;
	}

	/** The person's command `line`, as `/config`, goes in now. */
	commandSent(line: string): void {
		this.#command = { at: Date.now(), line };
	}

	/** The command that went in last did not, so it opened nothing. */
	commandRefused(): void {
		this.#command = null;
	}

	/** Takes what the Session reads of the Agent's screen now. */
	read(reading: LiveInterfaceReading): void {
		if (reading.kind === 'pending') return;
		if (reading.kind !== 'unknown') {
			this.#endSettling();
			if (this.#shown === null) return;
			this.#shown = null;
			this.#changed();
			return;
		}
		if (this.#shown !== null || this.#settling !== null) return;
		const since = Date.now();
		this.#settling = setTimeout(() => {
			this.#settling = null;
			const command = this.#command;
			this.#command = null;
			const opened =
				command !== null && since >= command.at && since - command.at <= OPENS_WITHIN_MS;
			this.#shown = { command: opened ? command.line : null };
			this.#changed();
		}, SETTLE_MS);
	}

	dispose(): void {
		this.#endSettling();
	}

	#endSettling(): void {
		if (this.#settling === null) return;
		clearTimeout(this.#settling);
		this.#settling = null;
	}
}
