import type {
	LiveInterfaceOutcome,
	LiveInterfaceReading,
	LivePageClose,
	LiveUnreadScreen,
} from './agent-conversation-live-contract';
import type { CommandWatch, SentCommand } from './LiveTerminal';

/** How long a screen reads as one the Session cannot read before it counts: a redraw reads so briefly. */
const SETTLE_MS = 600;
/** How soon after the person's command went in a screen that came counts as one it opened. */
const OPENS_WITHIN_MS = 5000;

const READY: LivePageClose = { kind: 'ready' };
const CLOSING: LivePageClose = { kind: 'closing' };
const STILL_OPEN: LivePageClose = { kind: 'still-open' };

/**
 * Whether the Agent shows a screen the conversation cannot show, which only the terminal shows: one
 * the Session cannot read, or a page in the Agent's input box's place; with the command the person
 * sent from the conversation that opened it, and how closing it from here stands, for a page that
 * asks nothing. A screen that reads so only for a moment, as while the Agent draws, does not count:
 * one counts once it stays so a little while, and is over once the screen reads as another, or a
 * close the Agent's screen showed done. A command opened it where it came soon after the command
 * went in, not before, and the conversation then takes that command as gone in, as the screen names
 * it, unless it turns out not to have gone in after all, when the screen names none.
 */
export class LiveUnreadWatch implements CommandWatch {
	readonly #changed: () => void;
	/** Closes the page the Agent shows; null where the Session does not. */
	readonly #closePage: (() => Promise<LiveInterfaceOutcome>) | null;
	/** Whether the screen read last is a page that asks nothing, which the Session closes. */
	#closable = false;
	/** How closing the screen stands, while it shows. */
	#close: LivePageClose = READY;
	/** Counts closes and the screens that ended, so that only the last close on its screen shows. */
	#closes = 0;
	/** The person's last command as it went in, until a screen it opened counts. */
	#command: SentCommand | null = null;
	/** The command that opened the screen shown; null for none known. */
	#openedBy: SentCommand | null = null;
	#settling: ReturnType<typeof setTimeout> | null = null;
	#shown: LiveUnreadScreen | null = null;

	constructor(changed: () => void, closePage: (() => Promise<LiveInterfaceOutcome>) | null) {
		this.#changed = changed;
		this.#closePage = closePage;
	}

	/** The screen the Agent shows that the conversation cannot show; null while it shows none. */
	current(): LiveUnreadScreen | null {
		return this.#shown;
	}

	/** Whether the screen read last is a page that asks nothing, which the Session closes. */
	pageOpen(): boolean {
		return this.#closable;
	}

	commandSent(command: SentCommand): void {
		this.#command = command;
	}

	commandRefused(command: SentCommand): void {
		if (this.#command === command) this.#command = null;
		if (this.#openedBy !== command) return;
		this.#openedBy = null;
		if (this.#shown !== null) this.#show();
	}

	/** Takes what the Session reads of the Agent's screen now. */
	read(reading: LiveInterfaceReading): void {
		if (reading.kind === 'pending') return;
		const page =
			reading.kind === 'read' && reading.surface.kind === 'page' ? reading.surface : null;
		if (reading.kind !== 'unknown' && page === null) {
			this.#endSettling();
			this.#closable = false;
			if (this.#shown === null) return;
			this.#end();
			this.#changed();
			return;
		}
		// A page that asks about a subagent's call is answered with the key that would close it, and a
		// screen the Session cannot read, if only for a moment, cannot be closed meanwhile.
		this.#closable = this.#closePage !== null && page !== null && !page.asking;
		if (this.#shown !== null) {
			this.#show();
			return;
		}
		if (this.#settling !== null) return;
		const since = Date.now();
		this.#settling = setTimeout(() => {
			this.#settling = null;
			const command = this.#command;
			this.#command = null;
			const opened =
				command !== null && since >= command.at && since - command.at <= OPENS_WITHIN_MS;
			this.#openedBy = opened ? command : null;
			this.#openedBy?.opened();
			this.#show();
		}, SETTLE_MS);
	}

	/** Closes the page the Agent shows, where `current` offers to. */
	close(): void {
		const closePage = this.#closePage;
		const shown = this.#shown;
		if (closePage === null || shown === null || shown.close === null) return;
		if (shown.close.kind === 'closing') return;
		this.#closes += 1;
		const closing = this.#closes;
		this.#close = CLOSING;
		this.#show();
		void closePage().then((outcome) => {
			if (closing !== this.#closes) return;
			if (outcome.kind === 'confirmed') {
				// The Agent's input box shows again, which the screen reads as next.
				this.#endSettling();
				this.#end();
				this.#changed();
				return;
			}
			this.#close =
				outcome.kind === 'refused' ? { kind: 'refused', reason: outcome.reason } : STILL_OPEN;
			if (this.#shown !== null) this.#show();
		});
	}

	dispose(): void {
		this.#endSettling();
		this.#closes += 1;
	}

	#show(): void {
		const close = this.#closable ? this.#close : null;
		const command = this.#openedBy?.line ?? null;
		const shown = this.#shown;
		if (shown !== null && shown.command === command && shown.close === close) return;
		this.#shown = { close, command };
		this.#changed();
	}

	/** The screen is over, with whatever close was on its way. */
	#end(): void {
		this.#closable = false;
		this.#shown = null;
		this.#openedBy = null;
		this.#close = READY;
		this.#closes += 1;
	}

	#endSettling(): void {
		if (this.#settling === null) return;
		clearTimeout(this.#settling);
		this.#settling = null;
	}
}
