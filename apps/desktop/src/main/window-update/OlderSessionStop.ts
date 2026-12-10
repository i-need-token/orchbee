import type {
	DesktopOlderSessionStop,
	DesktopWindowUpdateMainMessage,
} from '@orchbee/desktop-client-protocol';

import type { DesktopDiagnosticRecorder } from '../diagnostics';
import type { ServerStartAnswer } from '../server-connection';
import type { StopConsole } from './older-session-console';

/** How often Main reads whether the Session stopped while a console may stop it. */
const STOP_READ_PERIOD_MILLISECONDS = 2_000;
/** How long Main reads it after a console opened, or its command showed; then the offer returns. */
const STOP_WATCH_MILLISECONDS = 15 * 60_000;

export interface OlderSessionStopOptions {
	/**
	 * The release store's Client of the Session's version `version` when the store holds one whose
	 * `server stop` asks for the Session's name; null otherwise.
	 */
	readonly locateClient: (version: string) => Promise<string | null>;
	/**
	 * Opens a console window where the Client `program` stops the window's Session once the person
	 * types its name, or answers the command that does where no window opens.
	 */
	readonly openConsole: (program: string) => Promise<StopConsole>;
	/** Whether the window's Session runs no Server now, as this window's own Client reads it. */
	readonly readEnded: () => Promise<boolean>;
	readonly recordEvent: DesktopDiagnosticRecorder;
	/** Sends `message` to every served document. */
	readonly tell: (message: DesktopWindowUpdateMainMessage) => void;
}

/**
 * The restart of a Session's terminals that the window cannot join because the Session is too old,
 * which only the Orchbee that started it can stop. A start refused that way offers it while the
 * release store holds that Orchbee and its `server stop` asks for the Session's name. On request
 * Main opens a console window where that Orchbee stops the Session once the person types the name,
 * which nothing types for them, or shows the command that does where no window opens; it then reads
 * every two seconds whether the Session stopped, and once it did, every document loads again,
 * which starts the Session on the window's version, each terminal again in its folder. After 15
 * minutes without a stop the offer returns. A later start, and a later request, end an earlier
 * wait.
 */
export class OlderSessionStop {
	/** How many starts were followed; an answer read for an earlier one changes nothing. */
	#follows = 0;
	#disposed = false;
	#opening = false;
	readonly #options: OlderSessionStopOptions;
	/** The Client the offer stops the Session with, while one is offered. */
	#program: string | null = null;
	/** The latest wait for the stop: an earlier one ends at its next step. */
	#watch = 0;

	constructor(options: OlderSessionStopOptions) {
		this.#options = options;
	}

	/** Offers the stop after a start refused for a Session too old to join, and withdraws it after any other. */
	async follow(answer: ServerStartAnswer): Promise<void> {
		const follows = ++this.#follows;
		this.#watch += 1;
		this.#program = null;
		const version = tooOldSessionVersion(answer);
		if (version === null) return;
		const program = await this.#options.locateClient(version).catch(() => null);
		if (this.#disposed || follows !== this.#follows || program === null) return;
		this.#program = program;
		this.#tell({ state: 'offered' });
	}

	/** Opens the console a document asked for, then waits for the Session to stop. */
	async request(): Promise<void> {
		const program = this.#program;
		if (program === null || this.#opening || this.#disposed) return;
		const follows = this.#follows;
		const watch = ++this.#watch;
		this.#opening = true;
		let opened: StopConsole;
		try {
			opened = await this.#options.openConsole(program);
		} catch {
			this.#options.recordEvent('error', 'older-session-console-failed');
			return;
		} finally {
			this.#opening = false;
		}
		if (this.#disposed || follows !== this.#follows) return;
		if (opened.kind === 'opened') {
			this.#options.recordEvent('info', 'older-session-console-opened');
			this.#tell({ state: 'opened' });
		} else {
			this.#options.recordEvent('warning', 'older-session-console-unavailable');
			this.#tell({ command: opened.command, state: 'command' });
		}
		await this.#waitForStop(watch);
	}

	dispose(): void {
		this.#disposed = true;
		this.#watch += 1;
	}

	async #waitForStop(watch: number): Promise<void> {
		const until = Date.now() + STOP_WATCH_MILLISECONDS;
		while (this.#waiting(watch) && Date.now() < until) {
			await delay(STOP_READ_PERIOD_MILLISECONDS);
			if (!this.#waiting(watch)) return;
			const ended = await this.#options.readEnded().catch(() => false);
			if (!this.#waiting(watch)) return;
			if (ended) {
				this.#program = null;
				this.#options.recordEvent('info', 'older-session-stopped');
				this.#options.tell({ type: 'desktop-window-update-reload' });
				return;
			}
		}
		if (this.#waiting(watch)) this.#tell({ state: 'offered' });
	}

	#waiting(watch: number): boolean {
		return !this.#disposed && watch === this.#watch;
	}

	#tell(stop: DesktopOlderSessionStop): void {
		this.#options.tell({ stop, type: 'desktop-window-update-older-session' });
	}
}

/** The version of a Session the start `answer` refused as too old to join, when it named one. */
function tooOldSessionVersion(answer: ServerStartAnswer): string | null {
	const { restore } = answer;
	if (restore.kind !== 'refused' || restore.refusal.reason !== 'session-too-old') return null;
	return restore.refusal.sessionVersion;
}

function delay(milliseconds: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
