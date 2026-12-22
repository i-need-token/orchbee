import type { AgentPage } from '../agent-conversation-model';
import type { LiveInterfaceReading } from './live-interface-contract';
import type { CommandWatch, SentCommand } from './LiveTerminal';

/** How long a screen reads as one the Session cannot read before it counts: a redraw reads so briefly. */
const UNREAD_MS = 600;
/** How soon after the person's command went in a page that came counts as one it opened. */
const OPENS_WITHIN_MS = 5000;

/** What the watch asks of the way to the Agent's screen. */
interface Passage {
	/** Whether what is under way goes through pages of the Agent's by itself. */
	readonly passing: boolean;
	/** Whether nothing the person asked is under way there, and the screen reads as that left it. */
	readonly quiet: boolean;
}

/** The page the screen shows in the input box's place; null for a screen that shows none. */
function pageOn(reading: LiveInterfaceReading): AgentPage | null {
	if (reading.kind !== 'read') return null;
	const { surface } = reading;
	if (surface.kind === 'page') return surface.page;
	// What a subagent waits for shows as a request; its own page alone holds nothing to work in.
	if (surface.kind !== 'subagent' || surface.request !== null) return null;
	return {
		actions: [],
		ask: null,
		closable: true,
		field: null,
		form: [],
		note: null,
		rows: [],
		tabs: [],
		title: surface.name ?? '',
		window: null,
	};
}

/**
 * What the Agent shows in its input box's place: a page of its own, which the conversation shows as a
 * card, or a screen nothing here can read. A page counts as soon as it reads, but not one Orchbee
 * passes on its way to what the person asked; a screen that cannot be read counts once it stays so a
 * little while, since the Agent's screen reads so for a moment as it draws, and only once what the
 * person asked is over, which until then shows as under way. A page that came soon after a command of
 * the person's went in is the one the command opened, which the conversation then need not show as a
 * message.
 */
export class LivePageWatch implements CommandWatch {
	readonly #changed: () => void;
	/** The person's last command as it went in, until a page it opened shows. */
	#command: SentCommand | null = null;
	readonly #driver: Passage;
	#page: AgentPage | null = null;
	#reading: LiveInterfaceReading = { kind: 'pending' };
	/** Looks at a screen that cannot be read once more when it has stayed so long enough. */
	#settling: ReturnType<typeof setTimeout> | null = null;
	#unread = false;
	/** Since when the screen cannot be read; null while it reads. */
	#unreadSince: number | null = null;

	constructor(driver: Passage, changed: () => void) {
		this.#changed = changed;
		this.#driver = driver;
	}

	/** The page the Agent shows; null while it shows none. */
	page(): AgentPage | null {
		return this.#page;
	}

	/** Whether the Agent shows a screen nothing here can read. */
	unread(): boolean {
		return this.#unread;
	}

	commandSent(command: SentCommand): void {
		this.#command = command;
	}

	commandRefused(command: SentCommand): void {
		if (this.#command === command) this.#command = null;
	}

	/** Takes what the Session reads of the Agent's screen now. */
	read(reading: LiveInterfaceReading): void {
		if (reading.kind === 'pending') return;
		this.#reading = reading;
		this.look();
	}

	/** Takes the screen as it read last anew, as once what the person asked there is over. */
	look(): void {
		const reading = this.#reading;
		if (reading.kind === 'unknown') {
			this.#awaitUnread();
			return;
		}
		this.#endSettling();
		const page = pageOn(reading);
		if (page !== null && this.#page === null && this.#driver.passing) return;
		if (page !== null) this.#openedBy();
		if (page === this.#page && !this.#unread) return;
		this.#page = page;
		this.#unread = false;
		this.#changed();
	}

	dispose(): void {
		this.#endSettling();
	}

	/** Takes the page that shows as the one the person's last command opened, where it came soon after. */
	#openedBy(): void {
		const command = this.#command;
		this.#command = null;
		if (command !== null && Date.now() - command.at <= OPENS_WITHIN_MS) command.opened();
	}

	#awaitUnread(): void {
		if (this.#unread || this.#settling !== null) return;
		this.#unreadSince ??= Date.now();
		const left = this.#unreadSince + UNREAD_MS - Date.now();
		if (left > 0) {
			this.#settling = setTimeout(() => {
				this.#settling = null;
				this.#awaitUnread();
			}, left);
			return;
		}
		if (!this.#driver.quiet) return;
		this.#openedBy();
		this.#page = null;
		this.#unread = true;
		this.#changed();
	}

	#endSettling(): void {
		this.#unreadSince = null;
		if (this.#settling === null) return;
		clearTimeout(this.#settling);
		this.#settling = null;
	}
}
