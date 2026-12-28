import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

import {
	DesktopWindowUpdateRendererMessageSchema,
	type DesktopRelaunchPlace,
	type DesktopSessionUpdateState,
	type DesktopUpdateDownloadResult,
	type DesktopUpdateProgress,
	type DesktopUpdateWait,
	type DesktopWindowUpdateMainMessage,
	type DesktopWindowUpdateOffer,
} from '@orchbee/desktop-client-protocol';

import type { DesktopDiagnosticRecorder } from '../diagnostics';
import { isNewerProductVersion } from '../product-version';
import type {
	ServerStartAnswer,
	SessionMoves,
	UpdateRestart,
	UpdateRestartRequest,
} from '../server-connection';
import { OlderSessionStop, type OlderSessionStopOptions } from './OlderSessionStop';
import {
	resolveWindowInstallOffer,
	resolveWindowSwitchTarget,
	type WindowStoreReading,
} from './window-update-offer';

/**
 * The `client-server` capability that marks a Session of the first automatic-update release or
 * later, so a newer Client may join it (`crates/connection-handshake/src/registry.rs`).
 */
const COMPATIBILITY_WINDOW = 'compatibility-window';

/**
 * The last release whose Server never moves its Session onto a version the store makes active while
 * terminals run. A later Server does, keeping every terminal, and tries a refused move again by
 * itself, though not one that needs a Terminal Host replaced. The TUI and `orchbee update` keep the
 * same release, and a change sets both.
 */
const LAST_SERVER_WITHOUT_OWN_MOVE = '0.1.0-beta.30';

/** How long a place request waits for its document's reply before the switch goes ahead without one. */
const PLACE_REQUEST_TIMEOUT_MILLISECONDS = 1_000;

/** How often the moves off older Terminal Hosts are read at first: the Worker moves one terminal per turn. */
const MOVES_BRISK_PERIOD_MILLISECONDS = 2_000;
/** How long after a connect or a restart the moves are read that often. */
const MOVES_BRISK_MILLISECONDS = 180_000;
/** How often the moves are read after that. */
const MOVES_SLOW_PERIOD_MILLISECONDS = 15_000;
/** How long they are read that often: past the ten minutes after which a refused move is reported. */
const MOVES_SLOW_MILLISECONDS = 12 * 60_000;
/**
 * How often they are read after that, and while terminals are left, which the Worker tries again
 * after minutes.
 */
const MOVES_LEFT_PERIOD_MILLISECONDS = 60_000;

/** How long after a read of the moves the next one follows, `elapsed` after their watch began. */
function movesPeriod(elapsed: number): number {
	if (elapsed < MOVES_BRISK_MILLISECONDS) return MOVES_BRISK_PERIOD_MILLISECONDS;
	return elapsed < MOVES_SLOW_MILLISECONDS
		? MOVES_SLOW_PERIOD_MILLISECONDS
		: MOVES_LEFT_PERIOD_MILLISECONDS;
}

/** The first wait before a store watch that failed, or could not start, is tried again. */
const WATCH_RETRY_FIRST_MILLISECONDS = 2_000;
/** Each further try waits twice as long, up to this; a watch that ran this long starts over. */
const WATCH_RETRY_LONGEST_MILLISECONDS = 60_000;

/** How long a switch that unsaved edits or a web page hold waits before it is tried again. */
const HELD_RETRY_MILLISECONDS = 15_000;

/** How often an open Host replacement question reads what the Session runs. */
const REPLACEMENT_READ_PERIOD_MILLISECONDS = 10_000;

/** How a switch ended: its launcher did not start, what the window holds kept it, or it started. */
type SwitchOutcome = 'failed' | 'held' | 'started';

/** A store with nothing in it, as one that cannot be read reads. */
const EMPTY_STORE: WindowStoreReading = {
	activeRuntime: null,
	activeWindow: null,
	held: [],
	holdsOwn: false,
	installedOnOpening: null,
	notes: null,
	ready: null,
};

/** Main's end of one document's window-update port, as Electron's `MessagePortMain` offers it. */
export interface DesktopWindowUpdatePort {
	close(): void;
	on(event: 'message', listener: (event: { readonly data: unknown }) => void): void;
	postMessage(message: DesktopWindowUpdateMainMessage): void;
	start(): void;
}

/** Whether a document's window has focus, and how Main hears that the window gains it. */
export interface DesktopWindowUpdateFocus {
	isFocused(): boolean;
	/** Calls `listener` whenever the window gains focus; returns what stops those calls. */
	onFocus(listener: () => void): () => void;
}

export interface DesktopWindowUpdateOptions {
	/**
	 * Asks the page about unsaved edits, which another version's window is not given and a stopped
	 * Session cannot save; settles whether this window may leave for a switch or a stop.
	 */
	readonly askToLeave: () => Promise<boolean>;
	/** `desktop\` when the window runs from one of its version folders; null keeps the offer empty. */
	readonly desktopRoot: string | null;
	/**
	 * The version whose window did not open when Orchbee last switched to it: Update offers it, and
	 * only a press tries it again.
	 */
	readonly failed: string | null;
	/** Whether the page holds unsaved edits, which hold a switch the person did not ask for. */
	readonly holdsEdits: () => boolean;
	/**
	 * Installs the ready version `version` through the Client of the store's active runtime version
	 * `activeVersion`, with no download; settles true once it did.
	 */
	readonly installReady: (activeVersion: string, version: string) => Promise<boolean>;
	/**
	 * Settles whether the window may leave with nobody asked, for a switch nobody pressed: while an
	 * edit is unsaved or a web page asks before it is left, it stays as it is.
	 */
	readonly leaveUnasked: () => Promise<boolean>;
	/**
	 * The new version's Client joins the Session; the window now switches to that version at the place
	 * the asking document shows, returning `false` when launching it fails so this window stays.
	 * Further requests wait until it settles.
	 */
	readonly onJoinable: (
		version: string,
		place: DesktopRelaunchPlace | null,
	) => Promise<boolean | void>;
	/**
	 * For a Session too old for the window to join: the release store's Client that started it, the
	 * console where that Client stops it, and whether it stopped.
	 */
	readonly olderSessionStop: Omit<OlderSessionStopOptions, 'recordEvent' | 'tell'>;
	readonly ownVersion: string;
	/**
	 * Through this window's own Client, reads the product terminals that Terminal Hosts older than
	 * the Session's Server run, and whether its Worker's moves of them still run; `undefined` when
	 * the read fails.
	 */
	readonly readSessionMoves: () => Promise<SessionMoves | undefined>;
	/**
	 * Through this window's own Client, the version the Session's Server runs; `undefined` when the
	 * read fails or no Server runs.
	 */
	readonly readSessionVersion: () => Promise<string | undefined>;
	/** What the release store whose window store is `desktopRoot` names now. */
	readonly readStore: (desktopRoot: string) => Promise<WindowStoreReading>;
	readonly recordEvent: DesktopDiagnosticRecorder;
	/**
	 * Through the bundled Client of window version `version`, decides on a restart of the Session's
	 * Server and Worker for a switch to that version and runs it, keeping every terminal;
	 * `onMachines` hears how many managed machines the restart first waits for.
	 */
	readonly restartForVersion: (
		desktopRoot: string,
		version: string,
		request: UpdateRestartRequest,
		onMachines: (pending: number) => void,
	) => Promise<UpdateRestart>;
	/**
	 * Through this window's own Client, restarts the Session's Server and Worker onto this window's
	 * version, keeping every terminal; `onMachines` hears how many managed machines the restart first
	 * waits for.
	 */
	readonly restartSession: (
		request: UpdateRestartRequest,
		onMachines: (pending: number) => void,
	) => Promise<UpdateRestart>;
	/** Runs `server start --format json` through the bundled Client of window version `version`. */
	readonly startVersionClient: (desktopRoot: string, version: string) => Promise<ServerStartAnswer>;
	/** This window stays after `askToLeave` let it leave, so its next leave asks again. */
	readonly stay: () => void;
	/**
	 * Stops the Session through the window's page and settles true once the stop has ended; a
	 * confirmed Host replacement runs it before the switch.
	 */
	readonly stopSession: () => Promise<boolean>;
	/**
	 * Calls back whenever the store's records may have changed, and through `onError` once when the
	 * watch fails; returns what ends the watch, or null when the store cannot be watched now.
	 */
	readonly watchStore: (
		desktopRoot: string,
		onChange: () => void,
		onError: () => void,
	) => (() => void) | null;
}

interface PendingPlace {
	readonly requestId: string;
	/** Ends the request with `place`, or with null, and clears it from its document. */
	readonly settle: (place: DesktopRelaunchPlace | null) => void;
}

/**
 * The Session's move onto this window's version while its Server runs the older `sessionVersion`:
 * running now, or waiting for the reason `state` names.
 */
interface SessionMove {
	readonly sessionVersion: string;
	readonly state: DesktopSessionUpdateState;
}

/**
 * The product terminals a Session that runs `sessionVersion` still runs on Terminal Hosts as old as
 * `hostVersion` after its Worker's moves of them failed for long, which the person may restart.
 */
interface TerminalsLeft {
	readonly hostVersion: string;
	readonly sessionVersion: string;
	readonly terminalIds: readonly string[];
}

/** The step of an update under way, as its offer names it. */
type UpdateStep = Extract<DesktopUpdateProgress, { readonly state: 'running' }>['step'];

/**
 * An update under way that its offer shows: one of this window to `version`, whose last step is the
 * switch, or the move of the Session onto this window's version that the person asked for.
 */
type UpdateRun =
	| { readonly kind: 'session' }
	| { readonly kind: 'window'; readonly step: UpdateStep; readonly version: string };

/** Why the last try of this window's update to `version` stopped. */
interface UpdateStop {
	readonly progress: Extract<DesktopUpdateProgress, { readonly state: 'stopped' }>;
	readonly version: string;
}

/** What Update says of the active version whose window did not open. */
const DID_NOT_OPEN: UpdateStop['progress'] = {
	movesItself: false,
	reason: 'launch-failed',
	state: 'stopped',
};

/** What the offer of a window update is at each step: the store names its version ready, then active. */
const OFFERED_AT = {
	downloading: 'download',
	installing: 'install',
	switching: 'window',
} as const satisfies Readonly<Record<UpdateStep, DesktopWindowUpdateOffer['kind']>>;

/** The Host replacement a document was asked about, until its answer or its withdrawal. */
type HostReplacement =
	| {
			/** A switch to window `version`, whose Client `joins` the Session as it ran when asked. */
			readonly kind: 'window';
			readonly joins: boolean;
			readonly place: DesktopRelaunchPlace | null;
			readonly served: ServedPort;
			readonly version: string;
	  }
	| {
			/** A move of the Session onto this window's own version. */
			readonly kind: 'session';
			readonly served: ServedPort;
	  };

interface ServedPort {
	/** The focus sequence number of the document's latest focus: a higher number is more recent. */
	focusedAt: number;
	readonly focus: DesktopWindowUpdateFocus;
	open: boolean;
	pendingPlace: PendingPlace | undefined;
	readonly port: DesktopWindowUpdatePort;
	stopFollowingFocus: () => void;
}

/**
 * The window's update, as Main owns it, following the release store's records. Automatic runs only
 * stage a version, which the store records as ready. An opening of Orchbee installs it before there
 * is a window ({@link openWaitingVersion}); while a window is open Update offers it, and a click
 * installs it through the store's active Client, with no download. Once the store's active window
 * version is newer than this window, or the store moved off this window's version, as a downgrade
 * or a fallback does, the window switches to it by itself, with no click: at once when that version
 * joins the Session as it runs, which the Session's own Server, or the new window, then moves;
 * otherwise, and always after this window's own click, once that version's Client decided on a
 * restart of the Session and ran it. A version whose window did not open the last time is offered
 * instead, until a click tries it again. The person may also ask for a version that nothing
 * downloaded, as while automatic download is off: the page has the Session's Server download it,
 * and the window goes on as after a click on a ready one once the store names it. A switch waits
 * while the page holds unsaved edits or a web page asks before it is left, which the person's own
 * click asks about, and Update offers it while it waits for them, for the person's answer, or for
 * why the Session refused it. An offer the person has seen stays while its update runs, says the
 * step it is at, and, once the update stopped, why, so no press and no switch takes it out of
 * sight; one that the window makes by itself and nobody saw offered shows nothing. A restart
 * refused because another one runs is decided again once that one ends; a Session that runs the
 * version already needs none. Terminals that no restart can keep restart only once the person
 * confirms, and that confirmation decides again, so a Session that moved meanwhile restarts
 * nothing; an open question is withdrawn once the Session runs the version.
 *
 * A Session whose Server runs an older version than this window is moved onto this window's
 * version by itself once a document connects, unless the store holds this version back or the
 * window switches to a newer one; only a move that cannot happen now is offered, with why it waits,
 * until a request or a later document carries it out. A Session that runs this window's version or
 * a newer one has the moves of terminals off its older Terminal Hosts watched after each connect;
 * while they leave terminals there, every document is told which, with no Update offered and no
 * restart run for them, since a restart's Worker would fail on them the same way: the Worker keeps
 * trying them, and the person's restart of those terminals moves them at once.
 */
export class DesktopWindowUpdate {
	/**
	 * The version a press waits to go on with: until the store names it, or a newer one, ready, and
	 * what the window does by itself meanwhile has ended.
	 */
	#awaited: string | null = null;
	#checking = false;
	/** The version a click's install made active, whose switch the click drives. */
	#clicked: string | null = null;
	/** How many connects reported their Session's answer; a move compares it to tell a later one. */
	#connects = 0;
	#disposed = false;
	/** The version whose window did not open, until a press tries it again. */
	#failed: string | null;
	#focusSequence = 0;
	/** The next try of a switch that unsaved edits or a web page held. */
	#heldRetry: ReturnType<typeof setTimeout> | undefined;
	/** The ready version Update offers to install. */
	#install: string | null = null;
	/** The latest connect's Session answer, which decides again once a move that ran during it ends. */
	#latest: ServerStartAnswer | null = null;
	/** The newer window starts and this one ends, so what Update shows stays as it is. */
	#leaving = false;
	/** The terminals left on older Hosts, which Update's offers take precedence over. */
	#left: TerminalsLeft | null = null;
	/** How many managed machines the restart under way still waits for. */
	#machines = 0;
	/** The latest watch of the moves off older Hosts: an earlier one ends at its next step. */
	#movesWatch = 0;
	readonly #olderSessionStop: OlderSessionStop;
	readonly #options: DesktopWindowUpdateOptions;
	readonly #ports = new Set<ServedPort>();
	/** The offer every served document was last sent. */
	#published: DesktopWindowUpdateOffer | null = null;
	#reading: Promise<void> | null = null;
	#replacing: HostReplacement | undefined;
	#rereadRequested = false;
	/** The update under way that the offer shows. */
	#run: UpdateRun | null = null;
	#session: SessionMove | null = null;
	/** Why the window's update last stopped, until its next try or a change of what the store names. */
	#stop: UpdateStop | null = null;
	#stopWatching: (() => void) | undefined;
	#store: WindowStoreReading = EMPTY_STORE;
	/** The switch the window began by itself while it runs, which answers whether the window left. */
	#switching: Promise<boolean> | null = null;
	/** The active window version this window switches to by itself. */
	#target: string | null = null;
	/** The version the window already tried to switch to, which it tries again after a reconnect. */
	#tried: string | null = null;
	#watchRetry: ReturnType<typeof setTimeout> | undefined;
	#watchRetryDelay = WATCH_RETRY_FIRST_MILLISECONDS;

	constructor(options: DesktopWindowUpdateOptions) {
		this.#options = options;
		this.#failed = options.failed;
		this.#olderSessionStop = new OlderSessionStop({
			...options.olderSessionStop,
			recordEvent: options.recordEvent,
			tell: (message) => this.#tellAll(message),
		});
	}

	/** Whether this window can ever be offered a newer version: only from a release store's folder. */
	get offersUpdates(): boolean {
		return this.#options.desktopRoot !== null;
	}

	/** The active window version this window switches to, or null while it switches to none. */
	get offeredVersion(): string | null {
		return this.#target;
	}

	/**
	 * Whether an opening of Orchbee installed this window's version by itself, so nobody pressed
	 * Update for it and its page says what is new; answers once a read under way has ended.
	 */
	async installedOnOpening(): Promise<boolean> {
		await this.#reading;
		return this.#store.installedOnOpening === this.#options.ownVersion;
	}

	/**
	 * Once a document connected after the start `answer`: when the Session's Server runs a version
	 * older than this window, has this window's Client restart it onto this window's version, keeping
	 * every terminal. Every document reads that the Session updates meanwhile; the connection then
	 * ends and the window loads again once the new Server serves. The store is read first: a window
	 * that switches to a newer version, or whose own version the store holds back, moves nothing. A
	 * move that cannot happen now is offered with why it waits. A Session as new as this window, or
	 * one that names no version, clears that offer; a move or a switch already running leaves
	 * everything to it. A Session as new as this window or newer then has its moves of terminals off
	 * older Terminal Hosts watched, which alone settles the terminals left on them; another
	 * document's connect keeps those until its own read says otherwise. A connect also tries again a
	 * switch that waited. A start refused because the Session is too old to join offers instead the
	 * stop through the Orchbee that started it ({@link OlderSessionStop}).
	 */
	async moveSession(answer: ServerStartAnswer): Promise<void> {
		void this.#olderSessionStop.follow(answer);
		this.#connects += 1;
		this.#latest = answer;
		this.#tried = null;
		const connects = this.#connects;
		const root = this.#options.desktopRoot;
		if (root !== null) await this.#startRead(root);
		if (this.#disposed || this.#connects !== connects) return;
		const sessionVersion = answer.sessionVersion;
		if (
			sessionVersion === null ||
			!isNewerProductVersion(this.#options.ownVersion, sessionVersion)
		) {
			if (sessionVersion === null) this.#left = null;
			// A Host replacement asked for a move that no longer applies is withdrawn.
			if (this.#replacing?.kind === 'session') this.#withdraw(this.#replacing);
			this.#setSession(null);
			if (sessionVersion !== null) void this.#watchMoves(sessionVersion);
			return;
		}
		if (!this.#movesOntoOwnVersion()) {
			this.#setSession(null);
			return;
		}
		if (this.#checking || this.#disposed) return;
		// The restart's new Worker moves the terminals of older Hosts again.
		this.#left = null;
		this.#checking = true;
		try {
			this.#setSession({ sessionVersion, state: 'updating' });
			const restart = await this.#options
				.restartSession({ joins: joinsSession(answer), sessionOlder: true }, this.#reportMachines)
				.catch((): UpdateRestart => 'failed');
			if (this.#disposed || this.#superseded(connects, restart)) return;
			this.#settleSession(sessionVersion, restart);
		} finally {
			this.#endMove(connects);
		}
	}

	/**
	 * Before a refused start shows its refusal: a Session too old for this window to join is
	 * restarted onto this window's version where a restart keeps its terminals, after which the start
	 * runs again (`again`). A Session too new for this window, or one too old for it while the window
	 * switches to the version the store names active or the store holds this window's version back,
	 * switches the window to the active version, once that version serves it (`left`): no restart
	 * moves a Session onto a version the store holds back. Otherwise `refused` leaves the refusal to
	 * the page.
	 */
	async recoverRefusedStart(answer: ServerStartAnswer): Promise<'again' | 'left' | 'refused'> {
		const restore = answer.restore;
		if (restore.kind !== 'refused' || this.#disposed) return 'refused';
		const reason = restore.refusal.reason;
		if (reason !== 'desktop-too-old' && reason !== 'session-too-old') return 'refused';
		if (reason === 'desktop-too-old' || !(await this.#takesSessionOntoOwnVersion())) {
			return (await this.switchIfOffered()) ? 'left' : 'refused';
		}
		if (this.#checking || this.#disposed) return 'refused';
		this.#checking = true;
		try {
			const restart = await this.#options
				.restartSession({ joins: false, sessionOlder: true }, this.#reportMachines)
				.catch((): UpdateRestart => 'failed');
			// A Session that runs this window's version or a newer one by now needs no restart: the
			// start runs again and joins it.
			if (restart === 'not-needed') return this.#disposed ? 'refused' : 'again';
			const restarted = restart === 'restarted';
			this.#options.recordEvent(
				'info',
				restarted ? 'session-update-restarted' : 'session-update-refused',
			);
			return restarted && !this.#disposed ? 'again' : 'refused';
		} finally {
			this.#checking = false;
		}
	}

	/** Whether a switch is being checked or prepared, a Session restart included. */
	get checking(): boolean {
		return this.#checking;
	}

	/** Reads the store and follows its changes; a window outside a version folder offers nothing. */
	start(): void {
		this.#follow();
	}

	/**
	 * Reads the store from disk now (or extends a read already running) so the offer reflects the
	 * current records even when the watch has not fired yet.
	 */
	refresh(): Promise<void> {
		const root = this.#options.desktopRoot;
		if (root === null || this.#disposed) return Promise.resolve();
		this.#follow(true);
		return this.#startRead(root);
	}

	/**
	 * Refreshes the store from disk and, when the window switches to a newer version whose Client
	 * joins this Session, switches to it now, once the page let unsaved edits go; without `asks` it
	 * asks nothing, and what it would ask about keeps this window. Answers whether the launcher
	 * started; when false, the caller keeps this window.
	 */
	async switchIfOffered(
		resolvePlace?: () => Promise<DesktopRelaunchPlace | null> | DesktopRelaunchPlace | null,
		asks = true,
	): Promise<boolean> {
		const root = this.#options.desktopRoot;
		if (root === null || this.#disposed) return false;
		if (this.#switching === null) {
			if (this.#checking) return false;
			await this.refresh();
		}
		// A switch the window makes by itself, which the read may have begun, answers for this one,
		// unless what the page holds kept it, which this one asks about.
		if (this.#switching !== null) {
			const left = await this.#switching;
			if (left || !asks || this.#heldRetry === undefined) return left;
		}
		const version = this.#target;
		if (version === null || this.#disposed || this.#checking) return false;
		this.#tried = version;
		this.#checking = true;
		if (this.#offersWindowUpdate()) this.#begin('switching', version);
		let left = false;
		try {
			if (!(await this.#leaves(asks))) return false;
			const answer = await this.#options.startVersionClient(root, version).catch(() => null);
			if (this.#disposed) return false;
			if ((await this.#prepare(root, version, joinsSession(answer))) !== 'ready') return false;
			const place =
				resolvePlace === undefined ? null : await Promise.resolve(resolvePlace()).catch(() => null);
			if (this.#disposed) return false;
			left = (await this.#switch(version, place, asks)) === 'started';
			return left;
		} finally {
			this.#settleRequest(left);
		}
	}

	/**
	 * Serves one document's port: the current offer at once and every change, the store's release notes
	 * the same way, its requests, and its replies to place requests. `focus` tells whether the
	 * document's window has focus, which is where a place is asked of. A document is served once a
	 * Session start has answered, and on macOS the first start of a window with no store makes the
	 * window store then, so a store not yet followed is tried again at once.
	 */
	serve(port: DesktopWindowUpdatePort, focus: DesktopWindowUpdateFocus): { close(): void } {
		const served: ServedPort = {
			focus,
			focusedAt: ++this.#focusSequence,
			open: true,
			pendingPlace: undefined,
			port,
			stopFollowingFocus: () => undefined,
		};
		served.stopFollowingFocus = focus.onFocus(() => {
			served.focusedAt = ++this.#focusSequence;
		});
		this.#ports.add(served);
		port.on('message', ({ data }) => {
			const message = DesktopWindowUpdateRendererMessageSchema.safeParse(data);
			if (!served.open || !message.success) return;
			switch (message.data.type) {
				case 'desktop-window-update-refresh':
					void this.refresh();
					// The page restarted terminals left on older Hosts, which this read says.
					if (this.#left !== null) void this.#watchMoves(this.#left.sessionVersion);
					return;
				case 'desktop-window-update-place':
					this.#settlePlace(served, message.data);
					return;
				case 'desktop-window-update-requested':
					void this.#request(served, message.data);
					return;
				case 'desktop-window-update-host-replacement-answer':
					void this.#replaceHost(served, message.data.confirmed);
					return;
				case 'desktop-window-update-older-session-stop':
					void this.#olderSessionStop.request();
					return;
				case 'desktop-window-update-download-requested':
					this.#requestDownload(message.data.version);
					return;
				case 'desktop-window-update-download-ended':
					void this.#endDownload(message.data.result);
					return;
			}
		});
		port.start();
		port.postMessage({ offer: this.#published, type: 'desktop-window-update-offered' });
		const { notes } = this.#store;
		if (notes !== null) port.postMessage({ document: notes, type: 'desktop-window-update-notes' });
		this.#follow(true);
		return {
			close: () => {
				if (!served.open) return;
				this.#release(served);
				port.close();
			},
		};
	}

	dispose(): void {
		this.#disposed = true;
		this.#olderSessionStop.dispose();
		this.#stopWatching?.();
		this.#stopWatching = undefined;
		clearTimeout(this.#watchRetry);
		clearTimeout(this.#heldRetry);
		for (const served of this.#ports) {
			this.#release(served);
			served.port.close();
		}
	}

	/**
	 * The place the window being switched shows: the focused document's, else the most recently
	 * focused served document's. Resolves null when no document is served, when the asked document
	 * does not reply within a second, closes, or replies to another request.
	 */
	askPlace(): Promise<DesktopRelaunchPlace | null> {
		const served = this.#placeTarget();
		return served === undefined ? Promise.resolve(null) : this.#requestPlace(served);
	}

	/**
	 * Tells every open document how many managed machines a restart still waits for, 0 once none
	 * does; each document shows it in its notice, and beside the offer of the update it holds up.
	 */
	readonly #reportMachines = (pending: number): void => {
		this.#machines = pending;
		this.#publish();
		this.#tellAll({ pending, type: 'desktop-window-update-machines' });
	};

	/** Sends `message` to every open document. */
	#tellAll(message: DesktopWindowUpdateMainMessage): void {
		if (this.#disposed) return;
		for (const served of this.#ports) {
			if (served.open) served.port.postMessage(message);
		}
	}

	/** Sends `message` to the document that asked, while it is open, or with none to every document. */
	#tell(served: ServedPort | null, message: DesktopWindowUpdateMainMessage): void {
		if (served === null) this.#tellAll(message);
		else if (served.open) served.port.postMessage(message);
	}

	/** Whether the documents show an update of this window, which then stays in sight while it runs. */
	#offersWindowUpdate(): boolean {
		const kind = this.#published?.kind;
		return kind === 'window' || kind === 'install' || kind === 'download';
	}

	/**
	 * The update of this window to `version` is at `step`, which its offer says from now on; one that
	 * `waits` goes on with {@link #switchByItself} once it can.
	 */
	#begin(step: UpdateStep, version: string, waits = false): void {
		this.#awaited = waits ? version : null;
		this.#machines = 0;
		this.#run = { kind: 'window', step, version };
		this.#stop = null;
		this.#publish();
	}

	/** The update of this window to `version` stopped for `reason`, which its offer says until the next try. */
	#stopRun(version: string, reason: UpdateStop['progress']['reason'], movesItself = false): void {
		this.#awaited = null;
		this.#run = null;
		this.#stop = { progress: { movesItself, reason, state: 'stopped' }, version };
		this.#publish();
	}

	/**
	 * An update of this window that nothing carries on ended without a word, as one whose question
	 * about unsaved edits the person cancelled: its offer is as it was. The Server's download goes on
	 * whatever the window does meanwhile.
	 */
	#endRun(): void {
		if (this.#checking || this.#leaving) return;
		if (this.#run?.kind === 'window' && this.#run.step !== 'downloading') {
			this.#awaited = null;
			this.#run = null;
		}
		this.#publish();
	}

	/**
	 * The switch to `version` waits for `reason`, for a Session whose Server runs `sessionVersion`:
	 * its offer says so, and the document that asked, or with none every document.
	 */
	#switchWaits(
		served: ServedPort | null,
		reason: DesktopUpdateWait,
		version: string,
		sessionVersion?: string | null,
	): void {
		const waiting = this.#waiting(reason, version, sessionVersion);
		this.#stopRun(version, reason, waiting.movesItself);
		this.#tell(served, waiting);
	}

	/**
	 * The message that an update onto `version` waits for `reason`, for a Session whose Server runs
	 * `sessionVersion`, or as the window's latest connect found it.
	 */
	#waiting(
		reason: DesktopUpdateWait,
		version: string,
		sessionVersion: string | null = this.#latest?.sessionVersion ?? null,
	): Extract<DesktopWindowUpdateMainMessage, { type: 'desktop-window-update-waiting' }> {
		return {
			movesItself: this.#movesItself(reason, sessionVersion, version),
			reason,
			type: 'desktop-window-update-waiting',
		};
	}

	/**
	 * Whether the Session's Server, which runs `sessionVersion`, moves the Session onto `version` by
	 * itself once the wait `reason` ends: a Server after {@link LAST_SERVER_WITHOUT_OWN_MOVE} moves it
	 * onto the store's active version and tries again after a refusal whose cause ends by itself,
	 * which a background program, an older Client and another update are; a Host replacement and a
	 * failure wait for a press.
	 */
	#movesItself(reason: DesktopUpdateWait, sessionVersion: string | null, version: string): boolean {
		return (
			(reason === 'background-programs' || reason === 'clients' || reason === 'busy') &&
			sessionVersion !== null &&
			isNewerProductVersion(sessionVersion, LAST_SERVER_WITHOUT_OWN_MOVE) &&
			this.#store.activeRuntime === version
		);
	}

	/** The served document a place is asked of: the one whose window has focus, else the latest focused. */
	#placeTarget(): ServedPort | undefined {
		let latest: ServedPort | undefined;
		for (const served of this.#ports) {
			if (served.focus.isFocused()) return served;
			if (latest === undefined || served.focusedAt > latest.focusedAt) latest = served;
		}
		return latest;
	}

	#requestPlace(served: ServedPort): Promise<DesktopRelaunchPlace | null> {
		const requestId = randomUUID();
		return new Promise((resolve) => {
			let timer: ReturnType<typeof setTimeout> | undefined;
			const settle = (place: DesktopRelaunchPlace | null): void => {
				clearTimeout(timer);
				if (served.pendingPlace?.requestId === requestId) served.pendingPlace = undefined;
				resolve(place);
			};
			served.pendingPlace = { requestId, settle };
			timer = setTimeout(() => settle(null), PLACE_REQUEST_TIMEOUT_MILLISECONDS);
			try {
				served.port.postMessage({ requestId, type: 'desktop-window-update-place-requested' });
			} catch {
				settle(null);
			}
		});
	}

	/** A reply settles the pending request; one naming another request settles it with no place. */
	#settlePlace(
		served: ServedPort,
		reply: { readonly place: DesktopRelaunchPlace | null; readonly requestId: string },
	): void {
		const pending = served.pendingPlace;
		if (pending === undefined) return;
		pending.settle(pending.requestId === reply.requestId ? reply.place : null);
	}

	/** Forgets a served document: its focus listener, its pending place request, and its place in the set. */
	#release(served: ServedPort): void {
		served.open = false;
		served.stopFollowingFocus();
		this.#ports.delete(served);
		served.pendingPlace?.settle(null);
		if (this.#replacing?.served === served) this.#replacing = undefined;
	}

	/** Reads the store now and answers whether a Session may move onto this window's version. */
	async #takesSessionOntoOwnVersion(): Promise<boolean> {
		await this.refresh();
		return !this.#disposed && this.#movesOntoOwnVersion();
	}

	/**
	 * Whether an older Session moves onto this window's version: never while the window switches to
	 * another version, which moves it instead, nor while the store holds this version back.
	 */
	#movesOntoOwnVersion(): boolean {
		return this.#target === null && !this.#store.held.includes(this.#options.ownVersion);
	}

	/**
	 * Why the move waits, or null once it is over: `restart` moved the Session onto this window's
	 * version, recorded in the diagnostic log, or found it there or on a newer one already. A move
	 * that waits is offered with why.
	 */
	#settleSession(sessionVersion: string, restart: UpdateRestart): DesktopUpdateWait | null {
		if (restart === 'restarted') {
			this.#options.recordEvent('info', 'session-update-restarted');
			this.#setSession(null);
			return null;
		}
		if (restart === 'not-needed') {
			this.#setSession(null);
			return null;
		}
		const state = waitOf(restart);
		this.#options.recordEvent('info', 'session-update-waiting', { reason: state });
		this.#setSession({ sessionVersion, state });
		return state;
	}

	#setSession(session: SessionMove | null): void {
		this.#session = session;
		if (session?.state !== 'updating' && this.#run?.kind === 'session') this.#run = null;
		this.#publish();
	}

	/**
	 * Whether a connect since the move that began after connect `connects` found the Session as it
	 * runs now, as another Client's update or the move's own restart leaves it: then `restart` no
	 * longer says what the move waits for, and only a restart is recorded; that connect's answer
	 * decides again once the move ends.
	 */
	#superseded(connects: number, restart: UpdateRestart): boolean {
		if (this.#connects === connects) return false;
		if (restart === 'restarted') this.#options.recordEvent('info', 'session-update-restarted');
		return true;
	}

	/**
	 * Ends a move that began after connect `connects`; the answer of a later one decides again, else
	 * a switch the store asked for meanwhile goes ahead.
	 */
	#endMove(connects: number): void {
		this.#checking = false;
		const latest = this.#latest;
		if (this.#connects !== connects && latest !== null && !this.#disposed) {
			void this.moveSession(latest);
			return;
		}
		void this.#switchByItself();
		this.#endRun();
	}

	/**
	 * Reads the moves of the Session, which runs `sessionVersion`, while its Worker still moves
	 * terminals off Terminal Hosts older than its Server: every two seconds for three minutes, every
	 * fifteen until twelve, then every minute. Moves that leave product terminals there have every
	 * document told which; nothing restarts the Session for them, which would only fail on them
	 * again. The Worker keeps trying them, so they are read every minute from then on, and moves that
	 * go on, or a Session that lists none left, withdraw them. The watch ends once none is left, or
	 * with a read that fails after twelve minutes while no document was told of any; a later connect,
	 * or the page once it restarted terminals left, starts it again.
	 */
	async #watchMoves(sessionVersion: string): Promise<void> {
		const watch = ++this.#movesWatch;
		const began = Date.now();
		for (;;) {
			const moves = await this.#options.readSessionMoves().catch(() => undefined);
			if (this.#disposed || watch !== this.#movesWatch) return;
			if (moves?.kind === 'left') {
				if (this.#left === null) {
					this.#options.recordEvent('info', 'session-terminals-left', {
						terminals: moves.terminalIds.length,
					});
				}
				this.#setLeft({
					hostVersion: moves.version,
					sessionVersion,
					terminalIds: moves.terminalIds,
				});
			} else if (moves !== undefined) this.#setLeft(null);
			if (moves === null) return;
			const elapsed = Date.now() - began;
			const none = this.#left === null;
			if (none && moves === undefined && elapsed >= MOVES_SLOW_MILLISECONDS) return;
			await delay(none ? movesPeriod(elapsed) : MOVES_LEFT_PERIOD_MILLISECONDS);
			if (this.#disposed || watch !== this.#movesWatch) return;
		}
	}

	#setLeft(left: TerminalsLeft | null): void {
		this.#left = left;
		this.#publish();
	}

	/**
	 * Watches the store unless it already does, and reads it. A store that cannot be watched now, or
	 * whose watch failed, is watched again after a wait that doubles from two seconds to a minute;
	 * `now` tries at once instead of waiting.
	 */
	#follow(now = false): void {
		const root = this.#options.desktopRoot;
		if (root === null || this.#disposed || this.#stopWatching !== undefined) return;
		if (this.#watchRetry !== undefined) {
			if (!now) return;
			clearTimeout(this.#watchRetry);
			this.#watchRetry = undefined;
		}
		const began = Date.now();
		const stop = this.#options.watchStore(
			root,
			() => void this.#startRead(root),
			() => {
				this.#stopWatching = undefined;
				if (Date.now() - began >= WATCH_RETRY_LONGEST_MILLISECONDS) {
					this.#watchRetryDelay = WATCH_RETRY_FIRST_MILLISECONDS;
				}
				this.#retryWatch();
			},
		);
		if (stop === null) this.#retryWatch();
		else this.#stopWatching = stop;
		void this.#startRead(root);
	}

	#retryWatch(): void {
		if (this.#disposed || this.#watchRetry !== undefined) return;
		const wait = this.#watchRetryDelay;
		this.#watchRetryDelay = Math.min(wait * 2, WATCH_RETRY_LONGEST_MILLISECONDS);
		this.#watchRetry = setTimeout(() => {
			this.#watchRetry = undefined;
			this.#follow();
		}, wait);
	}

	/** One read at a time; a change seen during a read reads again once it ends. */
	#startRead(root: string): Promise<void> {
		if (this.#reading !== null) {
			this.#rereadRequested = true;
			return this.#reading;
		}
		const reading = this.#read(root);
		this.#reading = reading;
		return reading;
	}

	async #read(root: string): Promise<void> {
		try {
			do {
				this.#rereadRequested = false;
				const store = await this.#options.readStore(root).catch(() => EMPTY_STORE);
				if (this.#disposed) return;
				this.#apply(store);
			} while (this.#rereadRequested);
		} finally {
			// Cleared as the last pass ends, so a change seen from now on starts a read of its own.
			this.#reading = null;
		}
	}

	/**
	 * Takes in what the store names now: the version the window switches to, which it then tries,
	 * unless its window did not open before, and the ready version Update offers; why an earlier
	 * update stopped goes with the version it was about. A move of the Session that waits is no
	 * longer offered once the window switches instead or the store holds this window's version back.
	 */
	#apply(store: WindowStoreReading): void {
		const active = this.#activeTarget(store);
		const target = active === this.#failed ? null : active;
		const install = resolveWindowInstallOffer({ ownVersion: this.#options.ownVersion, store });
		if (target !== this.#target) this.#tried = null;
		if (target !== this.#target || install !== this.#install) this.#stop = null;
		if (store.notes !== this.#store.notes) {
			this.#tellAll({ document: store.notes, type: 'desktop-window-update-notes' });
		}
		this.#store = store;
		this.#target = target;
		this.#install = install;
		if (this.#session?.state !== 'updating' && !this.#movesOntoOwnVersion()) this.#session = null;
		void this.#switchByItself();
		this.#publish();
	}

	/** The active version `store` names where the window would switch to it, a failed one included. */
	#activeTarget(store: WindowStoreReading): string | null {
		return resolveWindowSwitchTarget({ ownVersion: this.#options.ownVersion, store });
	}

	/** Sends every served document what Update offers when that, or where its update stands, changed. */
	#publish(): void {
		const offer = this.#offer();
		if (isDeepStrictEqual(offer, this.#published)) return;
		this.#published = offer;
		this.#tellAll({ offer, type: 'desktop-window-update-offered' });
	}

	/**
	 * What Update offers now: an update under way that the person asked for or saw offered, whatever
	 * the store names meanwhile; else the version the window switches to while that switch waits, and
	 * nothing while it runs by itself; else the ready version a click installs; else one whose
	 * download stopped; else the active version whose window did not open; else a move of the Session
	 * onto this window's own version; and with none of them, the terminals left on older Hosts.
	 */
	#offer(): DesktopWindowUpdateOffer | null {
		const run = this.#run;
		const session = this.#session;
		if (run?.kind === 'window') {
			return {
				kind: OFFERED_AT[run.step],
				progress: { machines: this.#machines, state: 'running', step: run.step },
				version: run.version,
			};
		}
		if (run !== null && session !== null) return this.#sessionOffer(session, true);
		const stop = this.#stop;
		const stopped = stop === null ? {} : { progress: stop.progress };
		if (this.#target !== null) {
			if (this.#switching !== null && stop === null) return null;
			return { kind: 'window', ...stopped, version: this.#target };
		}
		if (this.#install !== null) return { kind: 'install', ...stopped, version: this.#install };
		if (stop !== null) return { kind: 'download', progress: stop.progress, version: stop.version };
		const failed = this.#failed;
		if (failed !== null && this.#activeTarget(this.#store) === failed) {
			return { kind: 'window', progress: DID_NOT_OPEN, version: failed };
		}
		if (session !== null) return this.#sessionOffer(session, false);
		const left = this.#left;
		if (left === null) return null;
		return {
			hostVersion: left.hostVersion,
			kind: 'terminals-left',
			terminalIds: [...left.terminalIds],
			version: left.sessionVersion,
		};
	}

	/** The offer of `session`, which runs because the person `asked` for it or stands as it is. */
	#sessionOffer({ sessionVersion, state }: SessionMove, asked: boolean): DesktopWindowUpdateOffer {
		const version = this.#options.ownVersion;
		return {
			kind: 'session',
			movesItself: state !== 'updating' && this.#movesItself(state, sessionVersion, version),
			...(asked
				? { progress: { machines: this.#machines, state: 'running', step: 'switching' } }
				: {}),
			sessionVersion,
			state,
			version,
		};
	}

	/** What the store names once a press can go on with it: the version it waits for, or a newer one. */
	#reached(): string | null {
		const named = this.#target ?? this.#install;
		return this.#awaited === null || named === null || isNewerProductVersion(this.#awaited, named)
			? null
			: named;
	}

	/**
	 * Switches to the version the store made active, with no click; before one is active, it installs
	 * the ready version a press waits for. A switch this window's click installed or waits for asks
	 * about unsaved edits and decides on the Session restart first, showing its progress. Any other
	 * one asks nothing: it waits while the page holds unsaved edits or a web page asks before it is
	 * left, trying again every fifteen seconds, and switches at once when its version joins the
	 * Session as it runs; otherwise that version's Client decides first. Each version is tried once;
	 * one that could not switch is tried again after a reconnect, and Update offers it meanwhile. A
	 * Terminal Host that must be replaced asks the document with focus, or the latest focused one.
	 */
	#switchByItself(): Promise<boolean> {
		const root = this.#options.desktopRoot;
		if (root === null || this.#checking || this.#disposed) return Promise.resolve(false);
		const version = this.#target;
		const reached = this.#reached();
		if (version === null) {
			if (reached !== null) void this.#installReady(null, reached);
			return Promise.resolve(false);
		}
		if (this.#tried === version && reached === null) return Promise.resolve(false);
		const clicked = this.#clicked === version || reached !== null;
		if (!clicked && (this.#heldRetry !== undefined || this.#options.holdsEdits())) {
			this.#retryHeld();
			return Promise.resolve(false);
		}
		this.#clicked = null;
		this.#tried = version;
		this.#checking = true;
		const switching = this.#switchNow(root, version, clicked);
		this.#switching = switching;
		if (this.#offersWindowUpdate()) this.#begin('switching', version);
		return switching;
	}

	/** The switch `#switchByItself` began, which answers whether this window left. */
	async #switchNow(root: string, version: string, clicked: boolean): Promise<boolean> {
		let left = false;
		try {
			if (clicked && !(await this.#leaves())) return false;
			const answer = await this.#options.startVersionClient(root, version).catch(() => null);
			if (this.#disposed || version !== this.#target) return false;
			const joins = joinsSession(answer);
			const prepared = joins && !clicked ? 'ready' : await this.#prepare(root, version, joins);
			if (this.#disposed || version !== this.#target) return false;
			if (prepared === 'ready') {
				this.#options.recordEvent('info', 'window-update-switching', { clicked });
				const place = await this.askPlace();
				const outcome = await this.#switchFor(null, version, place, false, clicked);
				// From here on what held it is known to, so the next tries unload no page.
				if (outcome === 'held' && !clicked) this.#retryHeld();
				left = outcome === 'started';
				return left;
			}
			const asked = this.#placeTarget();
			if (prepared === 'host-required' && asked !== undefined) {
				this.#ask({ joins, kind: 'window', place: null, served: asked, version });
				return false;
			}
			this.#switchWaits(null, prepared, version, answer?.sessionVersion ?? null);
			return false;
		} finally {
			this.#settleRequest(left);
		}
	}

	/** Tries a switch that was held again later, unless a try is already due. */
	#retryHeld(): void {
		if (this.#heldRetry !== undefined || this.#disposed) return;
		this.#tried = null;
		this.#heldRetry = setTimeout(() => {
			this.#heldRetry = undefined;
			void this.#switchByItself();
		}, HELD_RETRY_MILLISECONDS);
	}

	/**
	 * Whether window version `version`, whose Client `joins` the Session as it ran, can serve this
	 * window now: `ready` once that Client restarted the Session or found no restart needed, as when
	 * the Session already runs that version or a newer one; `host-required` when no restart can keep
	 * the terminals; otherwise why the switch waits, which the diagnostic log records. Terminals a
	 * Worker could not move off an older Host leave it ready: they stay where they run, and the new
	 * window says so.
	 */
	async #prepare(
		root: string,
		version: string,
		joins: boolean,
	): Promise<'ready' | DesktopUpdateWait> {
		const restart = await this.#options
			.restartForVersion(root, version, { joins, sessionOlder: false }, this.#reportMachines)
			.catch((): UpdateRestart => 'failed');
		if (this.#disposed) return 'other';
		if (restart === 'restarted') {
			this.#options.recordEvent('info', 'window-update-restarted');
			return 'ready';
		}
		if (restart === 'not-needed') {
			this.#options.recordEvent('info', 'window-update-joinable');
			return 'ready';
		}
		const wait = waitOf(restart);
		this.#options.recordEvent(
			'info',
			wait === 'host-required' ? 'window-update-host-replacement' : 'window-update-waiting',
			{ joins, reason: wait },
		);
		return wait;
	}

	/**
	 * A request for anything but the current offer, or one made while its update runs, does nothing:
	 * the offer the page shows follows Main's, and one run answers every click made during it. A
	 * ready version installs; a switch that waited is decided on again; a click made while the window
	 * moves the Session by itself goes on after that. The page asks for a download by itself
	 * ({@link #requestDownload}). Changing this (the Update action and its refusal and
	 * failure notices) needs a manual real-window self-test before merging; its steps are in
	 * `apps/desktop/README.md`, Window Update, Manual self-test.
	 */
	async #request(
		served: ServedPort,
		{ place, version }: { readonly place: DesktopRelaunchPlace | null; readonly version: string },
	): Promise<void> {
		const offer = this.#published;
		if (this.#run !== null || offer === null || version !== offer.version) return;
		// Terminals left on older Hosts are the person's to restart; no Update moves them sooner.
		if (offer.kind === 'terminals-left' || offer.kind === 'download') return;
		if (version === this.#failed) {
			// The press tries that version again; from here on it is like any other.
			this.#failed = null;
			if (offer.kind === 'window') this.#target = version;
		}
		if (this.#checking) {
			if (offer.kind === 'install') this.#begin('installing', version, true);
			if (offer.kind === 'window') this.#begin('switching', version, true);
			return;
		}
		if (offer.kind === 'session') {
			await this.#requestSessionMove(served, offer.sessionVersion);
			return;
		}
		if (offer.kind === 'install') {
			await this.#installReady(served, version);
			return;
		}
		const root = this.#options.desktopRoot;
		if (root === null) return;
		this.#tried = version;
		this.#checking = true;
		this.#begin('switching', version);
		let left = false;
		try {
			// Asked before anything is prepared: a cancelled update restarts nothing and starts nothing.
			if (!(await this.#leaves())) return;
			const answer = await this.#options.startVersionClient(root, version).catch(() => null);
			if (this.#disposed) return;
			const joins = joinsSession(answer);
			const prepared = await this.#prepare(root, version, joins);
			if (prepared === 'ready') {
				left = (await this.#switchFor(served, version, place, false)) === 'started';
				return;
			}
			if (prepared === 'host-required') {
				this.#ask({ joins, kind: 'window', place, served, version });
				return;
			}
			this.#switchWaits(served, prepared, version, answer?.sessionVersion ?? null);
		} finally {
			this.#settleRequest(left);
		}
	}

	/**
	 * The person asked for `version`, which nothing has downloaded: the page has the Session's Server
	 * download it, and {@link #switchByItself} goes on once the store names it, which it may already.
	 */
	#requestDownload(version: string): void {
		if (this.#options.desktopRoot === null || this.#run !== null) return;
		this.#begin('downloading', version, true);
		void this.refresh();
	}

	/**
	 * The Server's run that was to download the version ended with `result`. Once the store names the
	 * version, its install goes on by itself; otherwise the update stopped, or is over when the feed
	 * offers nothing newer any more.
	 */
	async #endDownload(result: DesktopUpdateDownloadResult): Promise<void> {
		await this.refresh();
		const run = this.#run;
		if (this.#disposed || run?.kind !== 'window' || run.step !== 'downloading') return;
		if (this.#reached() !== null) return;
		if (result === 'up-to-date') {
			this.#awaited = null;
			this.#run = null;
			this.#publish();
		} else this.#stopRun(run.version, result === 'installed' ? 'install-failed' : result);
	}

	/**
	 * A click on the ready version `version`, made now or while it had to wait: the store's active
	 * Client installs it, with no download, while the asking document, or with none every document,
	 * says so; the switch then follows by itself, driven by this click, once the store names the
	 * version active. A version that could not be installed stays offered with why, also once a damaged
	 * one has left the store, which the next click has downloaded again.
	 */
	async #installReady(served: ServedPort | null, version: string): Promise<void> {
		const active = this.#store.activeRuntime;
		this.#checking = true;
		let installed = false;
		try {
			this.#begin('installing', version);
			this.#tell(served, { state: 'installing', type: 'desktop-window-update-install' });
			installed =
				active !== null && (await this.#options.installReady(active, version).catch(() => false));
			if (this.#disposed) return;
			this.#options.recordEvent(
				'info',
				installed ? 'window-update-installed' : 'window-update-install-failed',
			);
			if (installed) this.#clicked = version;
			else {
				// What the install changed in the store is read first: read later, it withdraws the reason.
				await this.refresh();
				if (this.#disposed) return;
				this.#stopRun(version, 'install-failed');
			}
			this.#tell(served, {
				state: installed ? 'installed' : 'failed',
				type: 'desktop-window-update-install',
			});
		} finally {
			this.#checking = false;
		}
		if (installed) {
			await this.refresh();
			this.#endRun();
		} else void this.#switchByItself();
	}

	/**
	 * Asks the document `replacing.served` whether every terminal may restart, and while the
	 * question stays open reads what the Session runs: once it runs the version the question is
	 * about, or a newer one, the question is withdrawn and nothing restarts. The offer of a switch
	 * says meanwhile that it waits for the person.
	 */
	#ask(replacing: HostReplacement): void {
		if (replacing.kind === 'window') this.#stopRun(replacing.version, 'host-required');
		if (!replacing.served.open) return;
		this.#replacing = replacing;
		replacing.served.port.postMessage({ type: 'desktop-window-update-host-replacement' });
		void this.#watchReplacement(replacing);
	}

	async #watchReplacement(replacing: HostReplacement): Promise<void> {
		const version = replacing.kind === 'window' ? replacing.version : this.#options.ownVersion;
		while (this.#replacing === replacing && !this.#disposed) {
			await delay(REPLACEMENT_READ_PERIOD_MILLISECONDS);
			if (this.#replacing !== replacing || this.#disposed) return;
			const sessionVersion = await this.#options.readSessionVersion().catch(() => undefined);
			if (this.#replacing !== replacing || this.#disposed) return;
			if (sessionVersion !== undefined && !isNewerProductVersion(version, sessionVersion)) {
				this.#withdraw(replacing);
				return;
			}
		}
	}

	/**
	 * Withdraws the Host replacement `replacing` asked about, since the Session runs its version by
	 * now: the document says nothing restarts, a move no longer waits, and a switch goes ahead as any
	 * other would.
	 */
	#withdraw(replacing: HostReplacement): void {
		if (this.#replacing === replacing) this.#replacing = undefined;
		this.#options.recordEvent('info', 'update-host-replacement-withdrawn');
		if (replacing.served.open) {
			replacing.served.port.postMessage({
				type: 'desktop-window-update-host-replacement-withdrawn',
			});
		}
		if (replacing.kind === 'session') {
			this.#setSession(null);
			return;
		}
		this.#stop = null;
		this.#tried = null;
		void this.#switchByItself();
		this.#publish();
	}

	/**
	 * The person's answer to the Host replacement the document `served` asked about. Declined, the
	 * update waits for the person. Confirmed, it decides again, since the Session may have moved
	 * since the question: only while no restart can keep the terminals still does it stop the
	 * Session and then switch, so the newer version starts it again with every terminal restarted.
	 * Unsaved edits that hold the switch or the stop leave it offered.
	 */
	async #replaceHost(served: ServedPort, confirmed: boolean): Promise<void> {
		const replacing = this.#replacing;
		if (replacing?.served !== served || this.#checking) return;
		this.#replacing = undefined;
		if (replacing.kind === 'session') {
			// Declined, the move stays offered as it was; a move no longer offered stops nothing.
			if (confirmed && this.#session !== null) {
				await this.#replaceHostForSession(served, this.#session.sessionVersion);
			}
			return;
		}
		// A switch to a version the window no longer switches to: the current one decides anew.
		if (replacing.version !== this.#target) {
			void this.#switchByItself();
			return;
		}
		const root = this.#options.desktopRoot;
		if (!confirmed || root === null) {
			this.#switchWaits(served, 'host-required', replacing.version);
			return;
		}
		this.#checking = true;
		this.#begin('switching', replacing.version);
		let left = false;
		try {
			if (!(await this.#leaves())) return;
			const prepared = await this.#prepare(root, replacing.version, replacing.joins);
			if (this.#disposed) return;
			if (prepared === 'ready') {
				left =
					(await this.#switchFor(served, replacing.version, replacing.place, false)) === 'started';
				return;
			}
			if (prepared !== 'host-required') {
				this.#switchWaits(served, prepared, replacing.version);
				return;
			}
			const stopped = await this.#options.stopSession().catch(() => false);
			if (this.#disposed) return;
			if (!stopped) {
				this.#options.recordEvent('info', 'window-update-waiting', { reason: 'stop-failed' });
				this.#switchWaits(served, 'other', replacing.version);
				return;
			}
			this.#options.recordEvent('info', 'window-update-host-replaced');
			left =
				(await this.#switchFor(served, replacing.version, replacing.place, true)) === 'started';
		} finally {
			this.#settleRequest(left);
		}
	}

	/**
	 * A document's request to move the Session onto this window's version: this window's Client
	 * restarts it, keeping every terminal, after which the connection ends and the window loads again
	 * once the new Server serves. A Terminal Host that must be replaced asks the document first;
	 * a move that cannot happen tells it the update waits, with why in the offer.
	 */
	async #requestSessionMove(served: ServedPort, sessionVersion: string): Promise<void> {
		this.#checking = true;
		const connects = this.#connects;
		try {
			this.#beginSessionMove(sessionVersion);
			const restart = await this.#options
				.restartSession({ joins: true, sessionOlder: true }, this.#reportMachines)
				.catch((): UpdateRestart => 'failed');
			if (this.#disposed || this.#superseded(connects, restart)) return;
			const wait = this.#settleSession(sessionVersion, restart);
			if (wait === null || !served.open) return;
			if (wait === 'host-required') {
				this.#ask({ kind: 'session', served });
				return;
			}
			served.port.postMessage(this.#waiting(wait, this.#options.ownVersion, sessionVersion));
		} finally {
			this.#endMove(connects);
		}
	}

	/** The move of the Session that the person asked for runs, which its offer says from now on. */
	#beginSessionMove(sessionVersion: string): void {
		this.#machines = 0;
		this.#run = { kind: 'session' };
		this.#setSession({ sessionVersion, state: 'updating' });
	}

	/**
	 * The person confirmed that every terminal restarts for this window's version. The move decides
	 * again first, since the Session may have moved since the question: a Session that runs this
	 * version by now, or one a restart moved keeping its terminals, restarts nothing. Only while no
	 * restart can keep the terminals still does the Session stop, through the window's page, and the
	 * document load again, which starts it with this window's Client. Unsaved edits that hold the
	 * stop leave the move offered.
	 */
	async #replaceHostForSession(served: ServedPort, sessionVersion: string): Promise<void> {
		this.#checking = true;
		try {
			if (!(await this.#leaves())) return;
			this.#beginSessionMove(sessionVersion);
			const restart = await this.#options
				.restartSession({ joins: true, sessionOlder: true }, this.#reportMachines)
				.catch((): UpdateRestart => 'failed');
			if (this.#disposed) return;
			if (restart === 'not-needed' && served.open) {
				served.port.postMessage({ type: 'desktop-window-update-host-replacement-withdrawn' });
			}
			if (restart !== 'host-required') {
				const wait = this.#settleSession(sessionVersion, restart);
				if (wait !== null && served.open) {
					served.port.postMessage(this.#waiting(wait, this.#options.ownVersion, sessionVersion));
				}
				return;
			}
			const stopped = await this.#options.stopSession().catch(() => false);
			if (this.#disposed) return;
			if (!stopped) {
				this.#options.recordEvent('info', 'session-update-waiting', { reason: 'stop-failed' });
				this.#setSession({ sessionVersion, state: 'other' });
				if (served.open) {
					served.port.postMessage(this.#waiting('other', this.#options.ownVersion, sessionVersion));
				}
				return;
			}
			this.#options.recordEvent('info', 'session-update-host-replaced');
			this.#setSession(null);
			if (served.open) served.port.postMessage({ type: 'desktop-window-update-reload' });
		} finally {
			this.#settleRequest(false);
		}
	}

	/**
	 * Whether the page lets this window leave, which asks the person unless `asks` is false; never
	 * once this owner is disposed.
	 */
	async #leaves(asks = true): Promise<boolean> {
		const { askToLeave, leaveUnasked } = this.#options;
		return (await (asks ? askToLeave() : leaveUnasked())) && !this.#disposed;
	}

	/**
	 * Switches to window `version`, unless edits made since the request hold it: the launcher it starts
	 * waits for this window to end, so none may be left waiting on a question.
	 */
	async #switch(
		version: string,
		place: DesktopRelaunchPlace | null,
		asks: boolean,
	): Promise<SwitchOutcome> {
		if (!(await this.#leaves(asks))) return 'held';
		const started = await this.#options.onJoinable(version, place).catch(() => false);
		return started === false ? 'failed' : 'started';
	}

	/**
	 * Switches for the document that asked, or with none for every document, which hears a launch
	 * that failed, and whether a confirmed Host replacement had stopped the Session before it
	 * (`sessionStopped`); the offer then says so too.
	 */
	async #switchFor(
		served: ServedPort | null,
		version: string,
		place: DesktopRelaunchPlace | null,
		sessionStopped: boolean,
		asks = true,
	): Promise<SwitchOutcome> {
		const outcome = await this.#switch(version, place, asks);
		if (outcome === 'failed') {
			this.#options.recordEvent('error', 'window-update-launch-failed', { sessionStopped });
			this.#tell(served, { sessionStopped, type: 'desktop-window-update-failed' });
			this.#stopRun(version, sessionStopped ? 'session-stopped' : 'launch-failed');
		}
		return outcome;
	}

	/**
	 * Ends a request that asked to leave, or a switch the window began by itself; one this window did
	 * not leave for asks again the next time, and a switch the store asked for meanwhile goes ahead.
	 */
	#settleRequest(left: boolean): void {
		this.#checking = false;
		this.#leaving = left;
		if (left) return;
		this.#switching = null;
		this.#options.stay();
		void this.#switchByItself();
		this.#endRun();
	}
}

/** Whether the Session's answer says a Client of its version joins it as it runs. */
function joinsSession(answer: ServerStartAnswer | null): boolean {
	return answer?.negotiatedCapabilities.includes(COMPATIBILITY_WINDOW) === true;
}

/** Why an update waits after a restart answer that neither moved the Session nor found it moved. */
function waitOf(restart: Exclude<UpdateRestart, 'not-needed' | 'restarted'>): DesktopUpdateWait {
	if (restart === 'host-required') return 'host-required';
	if (restart === 'failed') return 'other';
	return restart.reason;
}

function delay(milliseconds: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
