import type {
	WorkbenchClientUpdate,
	WorkbenchUpdateCheck,
	WorkbenchUpdateCheckAction,
	WorkbenchUpdateCheckAnswer,
	WorkbenchUpdateCheckStatus,
	WorkbenchUpdateCheckUnavailableReason,
	WorkbenchUpdateDownloadResult,
	WorkbenchUpdatePhase,
} from '../types/workbench-client-update';

/** How often a queued or running run is read while a surface shows it or a download is followed. */
const READ_INTERVAL_MILLISECONDS = 1000;
/** How often the newer version the Session knows is read, which costs one short answer. */
const AVAILABLE_INTERVAL_MILLISECONDS = 60_000;
/**
 * How long an installed version may take to reach the host's offer. Main follows the release
 * store as it changes, and the TUI reads its store every 10 seconds; past this the status goes
 * back to Idle rather than claiming either outcome.
 */
const OFFER_WAIT_MILLISECONDS = 15_000;
/**
 * How long a followed download may go unanswered before it counts as failed: longer than a Session
 * takes to move to another version, after which the window loads again and asks anew.
 */
const DOWNLOAD_SILENCE_MILLISECONDS = 15_000;

const IDLE: WorkbenchUpdateCheckStatus = { kind: 'idle' };
const CHECKING: WorkbenchUpdateCheckStatus = { kind: 'checking' };
const INSTALLING: WorkbenchUpdateCheckStatus = { kind: 'installing' };
const UP_TO_DATE: WorkbenchUpdateCheckStatus = { kind: 'up-to-date' };
const FAILED = {
	check: { kind: 'failed', phase: 'check' },
	download: { kind: 'failed', phase: 'download' },
	install: { kind: 'failed', phase: 'install' },
} as const satisfies Readonly<Record<WorkbenchUpdatePhase, WorkbenchUpdateCheckStatus>>;
const SERVER_UNAVAILABLE: WorkbenchUpdateCheckStatus = {
	kind: 'unavailable',
	reason: 'installation',
};

/** A run is queued or under way: checking, downloading, or installing. */
function running(status: WorkbenchUpdateCheckStatus): boolean {
	return (
		status.kind === 'checking' || status.kind === 'downloading' || status.kind === 'installing'
	);
}

interface WorkbenchUpdateCheckModelOptions {
	/** One `workbench.update-check` exchange; it must not throw, and never waits for a run. */
	readonly ask: (action: WorkbenchUpdateCheckAction) => Promise<WorkbenchUpdateCheckAnswer>;
	/**
	 * The Session names a newer version it knows and this computer has not downloaded, which is then
	 * read from the start on, whether or not a surface shows the check.
	 */
	readonly followsAvailable?: boolean | undefined;
	/** The host's offer, which an installed version reaches. */
	readonly offer: Pick<WorkbenchClientUpdate, 'getSnapshot' | 'subscribe'>;
	/** How the run that {@link WorkbenchUpdateCheckModel.download} follows ended, once for each. */
	readonly onDownloadEnded?: ((result: WorkbenchUpdateDownloadResult) => void) | undefined;
	/** A run that was read left the store as it should be, which the host then reads at once. */
	readonly onStoreSettled?: (() => void) | undefined;
	/** Why the check can never run in this window, decided before any request; null when it can. */
	readonly unavailable: WorkbenchUpdateCheckUnavailableReason | null;
}

/**
 * Check for updates over the Session Server's automatic-update job, as the TUI's About runs it.
 * One exchange runs at a time. A run under way shows its stage, a finished result shows only for a
 * run this window asked for, a failure by the phase it ended in, and an installed version shows as
 * the host's offer, never as Up to date.
 *
 * Over the same exchanges it keeps the newer version the Session knows and nothing has downloaded,
 * and follows the download of a version Update asked for until its run ended, shown or not, which it
 * tells the host instead of showing it.
 */
export class WorkbenchUpdateCheckModel implements WorkbenchUpdateCheck {
	#asking = false;
	#available: string | null = null;
	#availableTimer: ReturnType<typeof setTimeout> | null = null;
	#awaitingOffer: ReturnType<typeof setTimeout> | null = null;
	#disposed = false;
	/** The run being read downloads the version Update asked for, whose end is the host's to show. */
	#downloading = false;
	readonly #listeners = new Set<() => void>();
	readonly #options: WorkbenchUpdateCheckModelOptions;
	#queued: Exclude<WorkbenchUpdateCheckAction, 'read'> | null = null;
	#readTimer: ReturnType<typeof setTimeout> | null = null;
	#shown = 0;
	/** Since when the reads of a followed download went unanswered. */
	#silentSince: number | null = null;
	/** This window asked for the run being read, so its end is this window's result. */
	#started = false;
	#status: WorkbenchUpdateCheckStatus;
	readonly #stopOffer: () => void;

	constructor(options: WorkbenchUpdateCheckModelOptions) {
		this.#options = options;
		this.#status =
			options.unavailable === null ? IDLE : { kind: 'unavailable', reason: options.unavailable };
		this.#stopOffer = options.offer.subscribe(() => this.#offerChanged());
		if (options.followsAvailable === true && options.unavailable === null) this.#followAvailable();
	}

	/** The newer version the Session knows and this computer has not downloaded, or null. */
	readonly getAvailable = (): string | null => this.#available;

	readonly getSnapshot = (): WorkbenchUpdateCheckStatus => this.#status;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	readonly start = (): void => {
		if (this.#disposed || running(this.#status) || this.#status.kind === 'unavailable') return;
		this.#started = true;
		this.#set(CHECKING);
		this.#request('check');
	};

	/**
	 * Has the Session download the version Update asked for, or joins the run that does already, as
	 * once the window loaded again in the middle of it, and follows the run until it ends.
	 */
	readonly download = (): void => {
		if (this.#disposed || this.#downloading) return;
		if (this.#options.unavailable !== null) {
			this.#options.onDownloadEnded?.('download-failed');
			return;
		}
		this.#downloading = true;
		this.#started = false;
		this.#silentSince = null;
		this.#clearOfferWait();
		this.#set(CHECKING);
		this.#request('start');
	};

	readonly show = (): (() => void) => {
		this.#shown += 1;
		if (this.#shown === 1 && !this.#disposed && this.#options.unavailable === null) {
			if (this.#status.kind === 'up-to-date' || this.#status.kind === 'failed') this.#set(IDLE);
			if (this.#awaitingOffer === null && !this.#asking) void this.#ask('read');
		}
		let shown = true;
		return () => {
			if (!shown) return;
			shown = false;
			this.#shown -= 1;
			if (this.#shown === 0 && !this.#downloading) this.#clearRead();
		};
	};

	dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		if (this.#availableTimer !== null) clearTimeout(this.#availableTimer);
		this.#clearRead();
		this.#clearOfferWait();
		this.#stopOffer();
		this.#listeners.clear();
	}

	/** Reads the version the Session knows now and from here on, beside every other exchange. */
	#followAvailable(): void {
		if (!this.#asking && this.#awaitingOffer === null) void this.#ask('read');
		this.#availableTimer = setTimeout(
			() => this.#followAvailable(),
			AVAILABLE_INTERVAL_MILLISECONDS,
		);
	}

	/** Asks for a run; an answer already on its way is for a run this press did not ask for. */
	#request(action: Exclude<WorkbenchUpdateCheckAction, 'read'>): void {
		if (this.#asking) this.#queued = action;
		else void this.#ask(action);
	}

	async #ask(action: WorkbenchUpdateCheckAction): Promise<void> {
		this.#asking = true;
		let answer: WorkbenchUpdateCheckAnswer;
		try {
			answer = await this.#options.ask(action);
		} catch {
			answer = { kind: 'not-answered' };
		}
		this.#asking = false;
		if (this.#disposed) return;
		this.#learnAvailable(answer);
		const queued = this.#queued;
		if (queued !== null) {
			this.#queued = null;
			void this.#ask(queued);
			return;
		}
		// Nobody waits for a run that no surface shows and nothing here asked for.
		if (this.#shown > 0 || this.#started || this.#downloading) this.#receive(answer);
	}

	/** An answer that never came says nothing about what the Session knows. */
	#learnAvailable(answer: WorkbenchUpdateCheckAnswer): void {
		const available = answer.available ?? null;
		if (answer.kind === 'not-answered' || available === this.#available) return;
		this.#available = available;
		this.#notify();
	}

	#receive(answer: WorkbenchUpdateCheckAnswer): void {
		if (answer.kind === 'installed' || answer.kind === 'up-to-date') {
			this.#options.onStoreSettled?.();
		}
		if (this.#downloading && this.#receiveDownload(answer)) return;
		switch (answer.kind) {
			case 'checking':
				this.#set(CHECKING);
				this.#scheduleRead();
				return;
			case 'downloading':
				this.#setDownloading(answer.version, answer.receivedBytes, answer.totalBytes);
				this.#scheduleRead();
				return;
			case 'installing':
				this.#set(INSTALLING);
				this.#scheduleRead();
				return;
			case 'up-to-date':
				this.#finish(UP_TO_DATE);
				return;
			// The version a run only checked for shows as the offer it is.
			case 'available':
				this.#finish(IDLE);
				return;
			case 'installed':
				if (!this.#started || this.#options.offer.getSnapshot()?.kind === 'client') {
					this.#finish(IDLE);
					return;
				}
				// Shows Installing until the host offers the installed version.
				this.#started = false;
				this.#set(INSTALLING);
				this.#clearOfferWait();
				this.#awaitingOffer = setTimeout(() => {
					this.#awaitingOffer = null;
					this.#set(IDLE);
				}, OFFER_WAIT_MILLISECONDS);
				return;
			// A run this window asked for that ran nothing, or whose answer was lost, failed its check.
			case 'idle':
			case 'not-answered':
				this.#finish(FAILED.check);
				return;
			case 'run-failed':
				this.#finish(FAILED[answer.phase]);
				return;
			case 'unavailable':
				this.#started = false;
				this.#set(SERVER_UNAVAILABLE);
				return;
		}
	}

	/** Takes in an answer about the followed download, unless it only says that the run goes on. */
	#receiveDownload(answer: WorkbenchUpdateCheckAnswer): boolean {
		if (answer.kind === 'not-answered') {
			this.#silentSince ??= Date.now();
			if (Date.now() - this.#silentSince < DOWNLOAD_SILENCE_MILLISECONDS) {
				this.#scheduleRead();
				return true;
			}
		} else this.#silentSince = null;
		const result = downloadResult(answer);
		if (result === null) return false;
		this.#downloading = false;
		this.#clearRead();
		this.#set(answer.kind === 'unavailable' ? SERVER_UNAVAILABLE : IDLE);
		this.#options.onDownloadEnded?.(result);
		return true;
	}

	/** Shows the download in whole percent, changing the status only when what it shows changes. */
	#setDownloading(version: string, receivedBytes: number, totalBytes: number): void {
		const percent = Math.min(100, Math.floor((receivedBytes * 100) / Math.max(1, totalBytes)));
		const current = this.#status;
		if (
			current.kind === 'downloading' &&
			current.percent === percent &&
			current.version === version
		) {
			return;
		}
		this.#set({ kind: 'downloading', percent, version });
	}

	/**
	 * A run ended: its result is this window's only when this window asked for it, and any other
	 * run's end leaves the result shown of one it did ask for.
	 */
	#finish(result: WorkbenchUpdateCheckStatus): void {
		if (this.#started) this.#set(result);
		else if (this.#status.kind !== 'up-to-date' && this.#status.kind !== 'failed') this.#set(IDLE);
		this.#started = false;
	}

	#offerChanged(): void {
		if (this.#awaitingOffer === null || this.#options.offer.getSnapshot()?.kind !== 'client')
			return;
		this.#clearOfferWait();
		this.#set(IDLE);
	}

	#scheduleRead(): void {
		this.#clearRead();
		if (this.#shown === 0 && !this.#downloading) return;
		this.#readTimer = setTimeout(() => {
			this.#readTimer = null;
			// The wait for the host's offer after an install reads nothing more.
			if (
				!this.#disposed &&
				!this.#asking &&
				this.#awaitingOffer === null &&
				running(this.#status)
			) {
				void this.#ask('read');
			}
		}, READ_INTERVAL_MILLISECONDS);
	}

	#clearRead(): void {
		if (this.#readTimer !== null) clearTimeout(this.#readTimer);
		this.#readTimer = null;
	}

	#clearOfferWait(): void {
		if (this.#awaitingOffer !== null) clearTimeout(this.#awaitingOffer);
		this.#awaitingOffer = null;
	}

	#set(status: WorkbenchUpdateCheckStatus): void {
		if (status === this.#status) return;
		this.#status = status;
		this.#notify();
	}

	#notify(): void {
		for (const listener of this.#listeners) {
			try {
				listener();
			} catch {
				// A listener's failure never stops the check or the other listeners.
			}
		}
	}
}

/**
 * How the run of a followed download ended by `answer`, or null while it goes on. A job that knows
 * of no run, or only of one that checked, lost it, as a Server started anew did.
 */
function downloadResult(answer: WorkbenchUpdateCheckAnswer): WorkbenchUpdateDownloadResult | null {
	switch (answer.kind) {
		case 'checking':
		case 'downloading':
		case 'installing':
			return null;
		case 'installed':
		case 'up-to-date':
			return answer.kind;
		case 'run-failed':
			return `${answer.phase}-failed`;
		case 'available':
		case 'idle':
		case 'not-answered':
		case 'unavailable':
			return 'download-failed';
	}
}
