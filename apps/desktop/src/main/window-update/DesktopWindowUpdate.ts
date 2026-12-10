import { randomUUID } from 'node:crypto';

import {
	DesktopWindowUpdateRendererMessageSchema,
	type DesktopRelaunchPlace,
	type DesktopSessionUpdateState,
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
import { resolveWindowUpdateOffer } from './window-update-offer';

/**
 * The `client-server` capability that marks a Session of the first automatic-update release or
 * later, so a newer Client may join it (`crates/connection-handshake/src/registry.rs`).
 */
const COMPATIBILITY_WINDOW = 'compatibility-window';

/** How long a place request waits for its document's reply before the switch goes ahead without one. */
const PLACE_REQUEST_TIMEOUT_MILLISECONDS = 1_000;

/** How often the moves off older Terminal Hosts are read: the Worker moves one terminal per turn. */
const MOVES_READ_PERIOD_MILLISECONDS = 2_000;
/** How many reads the moves get after a connect or a restart before what is left counts as normal. */
const MOVES_READS = 90;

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
	/** The version a fallback start came back from, which the window never offers while it runs. */
	readonly fallbackFrom: string | null;
	/**
	 * The new version's Client joins the Session; the window now switches to that version at the place
	 * the asking document shows, returning `false` when launching it fails so this window stays.
	 * Further requests wait until it settles.
	 */
	readonly onJoinable: (
		version: string,
		place: DesktopRelaunchPlace | null,
	) => Promise<boolean | void>;
	readonly ownVersion: string;
	/** The active window version the pointer names, or null. */
	readonly readPointer: (desktopRoot: string) => Promise<string | null>;
	/**
	 * Through this window's own Client, reads the product terminals that Terminal Hosts older than
	 * the Session's Server run, and whether its Worker's moves of them still run; `undefined` when
	 * the read fails.
	 */
	readonly readSessionMoves: () => Promise<SessionMoves | undefined>;
	readonly recordEvent: DesktopDiagnosticRecorder;
	/**
	 * Through the bundled Client of window version `version`, restarts the Session's Server and Worker
	 * when that version asks for it or cannot join (`joins` false), keeping every terminal;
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
	 * Stops the Session through the window's page, as Quit All does, and settles true once the stop
	 * has ended; a confirmed Host replacement runs it before the switch.
	 */
	readonly stopSession: () => Promise<boolean>;
	/**
	 * Calls back whenever the pointer may have changed; returns what ends the watch, or null when the
	 * folder cannot be watched now.
	 */
	readonly watchPointer: (desktopRoot: string, onChange: () => void) => (() => void) | null;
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
 * The product terminals a Session that runs this window's version still runs on Terminal Hosts as
 * old as `hostVersion` once its Worker's moves ended, which only the person's restart moves on.
 */
interface TerminalsLeft {
	readonly hostVersion: string;
	readonly terminalIds: readonly string[];
}

/** The Host replacement a document was asked about, until its answer. */
type HostReplacement =
	| {
			/** A switch to window `version`. */
			readonly kind: 'window';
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
 * The window's Update control, as Main owns it: the newer window version the pointer names, offered
 * to every document, and a document's request, or a Setup launch's, to switch to it. A request first
 * checks that the new version's Client joins this Session, and has that Client restart the Session
 * when it asks for it or cannot join; when neither serves, a document is told the update waits, and
 * a Setup launch falls back to focusing this window. A Session whose Server runs an older version
 * than this window is moved onto this window's version by itself once a document connects; only a
 * move that cannot happen now is offered, with why it waits, until a request or a later document
 * carries it out. A Session that runs this window's version has the moves of terminals off its
 * older Terminal Hosts watched after each connect; once they ended with terminals left there, every
 * document is told which, with no Update offered and no restart run for them, since a restart's
 * Worker would fail on them the same way: only the person's restart of those terminals moves them.
 */
export class DesktopWindowUpdate {
	#checking = false;
	/** How many connects reported their Session's answer; a move compares it to tell a later one. */
	#connects = 0;
	#disposed = false;
	#focusSequence = 0;
	/** The latest connect's Session answer, which decides again once a move that ran during it ends. */
	#latest: ServerStartAnswer | null = null;
	/** The latest watch of the moves off older Hosts: an earlier one ends at its next step. */
	#movesWatch = 0;
	#offer: string | null = null;
	readonly #options: DesktopWindowUpdateOptions;
	readonly #ports = new Set<ServedPort>();
	/** The offer every served document was last sent. */
	#published: DesktopWindowUpdateOffer | null = null;
	#reading: Promise<void> | null = null;
	#replacing: HostReplacement | undefined;
	#rereadRequested = false;
	#session: SessionMove | null = null;
	/** The terminals left on older Hosts, which Update's offers take precedence over. */
	#left: TerminalsLeft | null = null;
	#stopWatching: (() => void) | undefined;

	constructor(options: DesktopWindowUpdateOptions) {
		this.#options = options;
	}

	/** Whether this window can ever be offered a newer version: only from a release store's folder. */
	get offersUpdates(): boolean {
		return this.#options.desktopRoot !== null;
	}

	/** The newer window version this window offers, or null while it offers none. */
	get offeredVersion(): string | null {
		return this.#offer;
	}

	/**
	 * Once a document connected after the start `answer`: when the Session's Server runs a version
	 * older than this window, has this window's Client restart it onto this window's version, keeping
	 * every terminal. Every document reads that the Session updates meanwhile; the connection then
	 * ends and the window loads again once the new Server serves. A move that cannot happen now is
	 * offered with why it waits. A Session as new as this window, or one that names no version,
	 * clears that offer; a move or a switch already running leaves everything to it. A Session as
	 * new as this window then has its moves of terminals off older Terminal Hosts watched, which
	 * alone settles the terminals left on them; another document's connect keeps those until its own
	 * read says otherwise.
	 */
	async moveSession(answer: ServerStartAnswer): Promise<void> {
		this.#connects += 1;
		this.#latest = answer;
		const sessionVersion = answer.sessionVersion;
		if (
			sessionVersion === null ||
			!isNewerProductVersion(this.#options.ownVersion, sessionVersion)
		) {
			if (sessionVersion === null) this.#left = null;
			// A Host replacement asked for a move that no longer applies stops nothing.
			if (this.#replacing?.kind === 'session') this.#replacing = undefined;
			this.#setSession(null);
			if (sessionVersion !== null) void this.#watchMoves();
			return;
		}
		if (this.#checking || this.#disposed) return;
		// The restart's new Worker moves the terminals of older Hosts again.
		this.#left = null;
		this.#checking = true;
		const connects = this.#connects;
		try {
			this.#setSession({ sessionVersion, state: 'updating' });
			const restart = await this.#options
				.restartSession(
					{
						joins: answer.negotiatedCapabilities.includes(COMPATIBILITY_WINDOW),
						sessionOlder: true,
					},
					this.#reportMachines,
				)
				.catch((): UpdateRestart => 'failed');
			if (this.#disposed || this.#superseded(connects, restart)) return;
			this.#settleSession(sessionVersion, restart);
		} finally {
			this.#endMove(connects);
		}
	}

	/**
	 * Before a refused start shows its refusal: a Session too old for this window to join is
	 * restarted onto this window's version where a restart keeps its terminals, and true once it was,
	 * so the caller starts again; false leaves the refusal to the page.
	 */
	async restartRefusedSession(answer: ServerStartAnswer): Promise<boolean> {
		const restore = answer.restore;
		if (
			restore.kind !== 'refused' ||
			restore.refusal.reason !== 'session-too-old' ||
			this.#checking ||
			this.#disposed
		) {
			return false;
		}
		this.#checking = true;
		try {
			const restart = await this.#options
				.restartSession({ joins: false, sessionOlder: true }, this.#reportMachines)
				.catch((): UpdateRestart => 'failed');
			// A Session that runs this window's version or a newer one by now needs no restart: the
			// start runs again and joins it.
			if (restart === 'not-needed') return !this.#disposed;
			const restarted = restart === 'restarted';
			this.#options.recordEvent(
				'info',
				restarted ? 'session-update-restarted' : 'session-update-refused',
			);
			return restarted && !this.#disposed;
		} finally {
			this.#checking = false;
		}
	}

	/** Whether a switch is being checked or prepared, a Session restart included. */
	get checking(): boolean {
		return this.#checking;
	}

	/** Reads the pointer and follows its changes; a window outside a version folder offers nothing. */
	start(): void {
		this.#follow();
	}

	/**
	 * Reads the pointer from disk now (or extends a read already running) so the offer reflects the
	 * current `active.json` even when `fs.watch` has not fired yet.
	 */
	refresh(): Promise<void> {
		const root = this.#options.desktopRoot;
		if (root === null || this.#disposed) return Promise.resolve();
		this.#follow();
		return this.#startRead(root);
	}

	/**
	 * Refreshes the pointer from disk and, when it offers a newer version whose Client joins this
	 * Session, switches to that version, once the page let unsaved edits go. Answers whether the
	 * launcher started; when false, the caller keeps and focuses this window.
	 */
	async switchIfOffered(
		resolvePlace?: () => Promise<DesktopRelaunchPlace | null> | DesktopRelaunchPlace | null,
	): Promise<boolean> {
		const root = this.#options.desktopRoot;
		if (root === null || this.#disposed || this.#checking) return false;
		await this.refresh();
		const version = this.#offer;
		if (version === null || this.#disposed || this.#checking) return false;
		this.#checking = true;
		let left = false;
		try {
			if (!(await this.#leaves())) return false;
			const answer = await this.#options.startVersionClient(root, version).catch(() => null);
			if (this.#disposed) return false;
			if ((await this.#prepare(root, version, answer)) !== 'ready') return false;
			const place =
				resolvePlace === undefined ? null : await Promise.resolve(resolvePlace()).catch(() => null);
			if (this.#disposed) return false;
			left = (await this.#switch(version, place)) === 'started';
			return left;
		} finally {
			this.#settleRequest(left);
		}
	}

	/**
	 * Serves one document's port: the current offer at once and every change, its requests, and its
	 * replies to place requests. `focus` tells whether the document's window has focus, which is where
	 * a place is asked of. A document is served once a Session start has answered, and on macOS the
	 * first start of a window with no store makes the window store then, so a pointer folder not yet
	 * followed is tried again.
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
					if (this.#left !== null) void this.#watchMoves();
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
			}
		});
		port.start();
		port.postMessage({ offer: this.#published, type: 'desktop-window-update-offered' });
		this.#follow();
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
		this.#stopWatching?.();
		this.#stopWatching = undefined;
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
	 * does; each document shows it in its notice.
	 */
	readonly #reportMachines = (pending: number): void => {
		if (this.#disposed) return;
		for (const served of this.#ports) {
			if (served.open) served.port.postMessage({ pending, type: 'desktop-window-update-machines' });
		}
	};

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

	/**
	 * Whether the move is over: `restart` moved the Session onto this window's version, recorded in
	 * the diagnostic log, or found it there or on a newer one already. Otherwise the move is offered
	 * with why it waits.
	 */
	#settleSession(sessionVersion: string, restart: UpdateRestart): boolean {
		if (restart === 'restarted') {
			this.#options.recordEvent('info', 'session-update-restarted');
			this.#setSession(null);
			return true;
		}
		if (restart === 'not-needed') {
			this.#setSession(null);
			return true;
		}
		let state: Exclude<DesktopSessionUpdateState, 'updating'>;
		if (restart === 'host-required') state = 'host-required';
		else if (restart === 'failed') state = 'other';
		else state = restart.reason;
		this.#options.recordEvent('info', 'session-update-waiting', { reason: state });
		this.#setSession({ sessionVersion, state });
		return false;
	}

	#setSession(session: SessionMove | null): void {
		this.#session = session;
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

	/** Ends a move that began after connect `connects`; the answer of a later one decides again. */
	#endMove(connects: number): void {
		this.#checking = false;
		const latest = this.#latest;
		if (this.#connects !== connects && latest !== null && !this.#disposed) {
			void this.moveSession(latest);
		}
	}

	/**
	 * Reads the Session's moves every two seconds, at most {@link MOVES_READS} times, while its Worker
	 * still moves terminals off Terminal Hosts older than its Server. Once those moves ended with
	 * product terminals left there, every document is told which, and the watch ends: nothing restarts
	 * the Session for them, which would only fail on them again. Moves that run again, or a Session
	 * that lists none left, withdraw them. A read that fails changes nothing; a later connect, or the
	 * page once it restarted terminals left, starts the watch again.
	 */
	async #watchMoves(): Promise<void> {
		const watch = ++this.#movesWatch;
		for (let read = 1; ; read += 1) {
			const moves = await this.#options.readSessionMoves().catch(() => undefined);
			if (this.#disposed || watch !== this.#movesWatch) return;
			if (moves?.kind === 'ended') {
				if (this.#left === null) {
					this.#options.recordEvent('info', 'session-terminals-left', {
						terminals: moves.terminalIds.length,
					});
				}
				this.#setLeft({ hostVersion: moves.version, terminalIds: moves.terminalIds });
				return;
			}
			if (moves !== undefined) this.#setLeft(null);
			if (moves === null || read >= MOVES_READS) return;
			await new Promise((resolve) => setTimeout(resolve, MOVES_READ_PERIOD_MILLISECONDS));
			if (this.#disposed || watch !== this.#movesWatch) return;
		}
	}

	#setLeft(left: TerminalsLeft | null): void {
		this.#left = left;
		this.#publish();
	}

	/**
	 * Watches the pointer's folder unless it already does, and reads the pointer. A folder that cannot
	 * be watched yet leaves the watch to the next call.
	 */
	#follow(): void {
		const root = this.#options.desktopRoot;
		if (root === null || this.#disposed || this.#stopWatching !== undefined) return;
		this.#stopWatching =
			this.#options.watchPointer(root, () => void this.#startRead(root)) ?? undefined;
		void this.#startRead(root);
	}

	/** One read at a time; a change seen during a read reads again once it ends. */
	#startRead(root: string): Promise<void> {
		if (this.#reading !== null) {
			this.#rereadRequested = true;
			return this.#reading;
		}
		const reading = this.#read(root).finally(() => {
			this.#reading = null;
		});
		this.#reading = reading;
		return reading;
	}

	async #read(root: string): Promise<void> {
		do {
			this.#rereadRequested = false;
			const activeVersion = await this.#options.readPointer(root).catch(() => null);
			if (this.#disposed) return;
			this.#setOffer(
				resolveWindowUpdateOffer({
					activeVersion,
					fallbackFrom: this.#options.fallbackFrom,
					ownVersion: this.#options.ownVersion,
				}),
			);
		} while (this.#rereadRequested);
	}

	#setOffer(offer: string | null): void {
		if (offer === this.#offer) return;
		this.#offer = offer;
		this.#publish();
	}

	/**
	 * Sends every served document what Update offers when that changed: a newer window, which also
	 * moves the Session, before a move of the Session onto this window's own version, and with
	 * neither, the terminals left on older Hosts.
	 */
	#publish(): void {
		const session = this.#session;
		const left = this.#left;
		let offer: DesktopWindowUpdateOffer | null = null;
		if (this.#offer !== null) offer = { kind: 'window', version: this.#offer };
		else if (session !== null) {
			offer = {
				kind: 'session',
				sessionVersion: session.sessionVersion,
				state: session.state,
				version: this.#options.ownVersion,
			};
		} else if (left !== null) {
			offer = {
				hostVersion: left.hostVersion,
				kind: 'terminals-left',
				terminalIds: [...left.terminalIds],
				version: this.#options.ownVersion,
			};
		}
		if (sameOffer(offer, this.#published)) return;
		this.#published = offer;
		for (const served of this.#ports) {
			served.port.postMessage({ offer, type: 'desktop-window-update-offered' });
		}
	}

	/**
	 * Whether version `version` can serve this window after its start `answer`: `ready` when it joins
	 * the Session, and restarts it first when it asks for that, or it cannot join and restarted it;
	 * `host-required` when a Terminal Host must be replaced first. Terminals a Worker could not move
	 * off an older Host leave it ready: they stay where they run, and the new window says so.
	 * Otherwise the diagnostic log records why the update waits.
	 */
	async #prepare(
		root: string,
		version: string,
		answer: ServerStartAnswer | null,
	): Promise<'host-required' | 'ready' | 'waiting'> {
		const joins = answer?.negotiatedCapabilities.includes(COMPATIBILITY_WINDOW) === true;
		const restart = await this.#options
			.restartForVersion(root, version, { joins, sessionOlder: false }, this.#reportMachines)
			.catch((): UpdateRestart => 'failed');
		if (this.#disposed) return 'waiting';
		if (restart === 'restarted') {
			this.#options.recordEvent('info', 'window-update-restarted');
			return 'ready';
		}
		if (restart === 'host-required') {
			this.#options.recordEvent('info', 'window-update-host-replacement');
			return 'host-required';
		}
		if (joins) {
			if (restart === 'not-needed') {
				this.#options.recordEvent('info', 'window-update-joinable');
				return 'ready';
			}
			this.#options.recordEvent('info', 'window-update-waiting', { reason: 'restart-failed' });
			return 'waiting';
		}
		this.#recordWaiting(answer);
		return 'waiting';
	}

	#recordWaiting(answer: ServerStartAnswer | null): void {
		if (answer === null || answer.negotiatedCapabilities.length === 0) {
			this.#options.recordEvent('info', 'window-update-waiting', {
				reason: answer?.restore.kind === 'refused' ? 'start-refused' : 'no-capabilities',
			});
			return;
		}
		this.#options.recordEvent('info', 'window-update-waiting', {
			reason: 'capability-missing',
		});
	}

	/**
	 * A request for anything but the current offer, or one made while a check or its switch runs, does
	 * nothing: the offer the page shows follows Main's, and one check answers every click made during
	 * it. Changing this (the Update action and its refusal and failure notices) needs a manual
	 * real-window self-test before merging; its steps are in `apps/desktop/README.md`, Window Update,
	 * Manual self-test.
	 */
	async #request(
		served: ServedPort,
		{ place, version }: { readonly place: DesktopRelaunchPlace | null; readonly version: string },
	): Promise<void> {
		const offer = this.#published;
		if (this.#checking || offer === null || version !== offer.version) return;
		// Terminals left on older Hosts are the person's to restart; no Update moves them.
		if (offer.kind === 'terminals-left') return;
		if (offer.kind === 'session') {
			await this.#requestSessionMove(served, offer.sessionVersion);
			return;
		}
		const root = this.#options.desktopRoot;
		if (root === null) return;
		this.#checking = true;
		let left = false;
		try {
			// Asked before anything is prepared: a cancelled update restarts nothing and starts nothing.
			if (!(await this.#leaves())) return;
			const answer = await this.#options.startVersionClient(root, version).catch(() => null);
			if (this.#disposed) return;
			const prepared = await this.#prepare(root, version, answer);
			if (prepared === 'ready') {
				left = await this.#switchFor(served, version, place);
				return;
			}
			if (prepared === 'host-required' && served.open) {
				this.#replacing = { kind: 'window', place, served, version };
				served.port.postMessage({ type: 'desktop-window-update-host-replacement' });
				return;
			}
			if (served.open) served.port.postMessage({ type: 'desktop-window-update-waiting' });
		} finally {
			this.#settleRequest(left);
		}
	}

	/**
	 * The person's answer to the Host replacement the document `served` asked about. Confirmed for
	 * the current offer, it stops the Session and then switches, so the newer version starts it again
	 * with every terminal restarted. Declined, or once the stop fails, the update waits. Unsaved
	 * edits that hold the switch or the stop leave it offered.
	 */
	async #replaceHost(served: ServedPort, confirmed: boolean): Promise<void> {
		const replacing = this.#replacing;
		if (replacing?.served !== served || this.#checking) return;
		this.#replacing = undefined;
		if (replacing.kind === 'session') {
			// Declined, the move stays offered as it was; a move no longer offered stops nothing.
			if (confirmed && this.#session !== null) await this.#replaceHostForSession(served);
			return;
		}

		if (!confirmed || replacing.version !== this.#offer) {
			if (served.open) served.port.postMessage({ type: 'desktop-window-update-waiting' });
			return;
		}
		this.#checking = true;
		let left = false;
		try {
			if (!(await this.#leaves())) return;
			const stopped = await this.#options.stopSession().catch(() => false);
			if (this.#disposed) return;
			if (!stopped) {
				this.#options.recordEvent('info', 'window-update-waiting', { reason: 'stop-failed' });
				if (served.open) served.port.postMessage({ type: 'desktop-window-update-waiting' });
				return;
			}
			this.#options.recordEvent('info', 'window-update-host-replaced');
			left = await this.#switchFor(served, replacing.version, replacing.place);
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
			this.#setSession({ sessionVersion, state: 'updating' });
			const restart = await this.#options
				.restartSession({ joins: true, sessionOlder: true }, this.#reportMachines)
				.catch((): UpdateRestart => 'failed');
			if (this.#disposed || this.#superseded(connects, restart)) return;
			if (this.#settleSession(sessionVersion, restart) || !served.open) return;
			if (restart === 'host-required') {
				this.#replacing = { kind: 'session', served };
				served.port.postMessage({ type: 'desktop-window-update-host-replacement' });
				return;
			}
			served.port.postMessage({ type: 'desktop-window-update-waiting' });
		} finally {
			this.#endMove(connects);
		}
	}

	/**
	 * The person confirmed that every terminal restarts for this window's version: the Session stops,
	 * as Quit All stops it, and the document loads again, which starts it with this window's Client.
	 * Unsaved edits that hold the stop leave the move offered.
	 */
	async #replaceHostForSession(served: ServedPort): Promise<void> {
		this.#checking = true;
		try {
			if (!(await this.#leaves())) return;
			const stopped = await this.#options.stopSession().catch(() => false);
			if (this.#disposed) return;
			if (!stopped) {
				this.#options.recordEvent('info', 'session-update-waiting', { reason: 'stop-failed' });
				if (served.open) served.port.postMessage({ type: 'desktop-window-update-waiting' });
				return;
			}
			this.#options.recordEvent('info', 'session-update-host-replaced');
			this.#setSession(null);
			if (served.open) served.port.postMessage({ type: 'desktop-window-update-reload' });
		} finally {
			this.#settleRequest(false);
		}
	}

	/** Whether the page lets this window leave; never once this owner is disposed. */
	async #leaves(): Promise<boolean> {
		return (await this.#options.askToLeave()) && !this.#disposed;
	}

	/**
	 * Switches to window `version`, unless edits made since the request hold it: the launcher it starts
	 * waits for this window to end, so none may be left waiting on a question.
	 */
	async #switch(
		version: string,
		place: DesktopRelaunchPlace | null,
	): Promise<'failed' | 'held' | 'started'> {
		if (!(await this.#leaves())) return 'held';
		const started = await this.#options.onJoinable(version, place).catch(() => false);
		return started === false ? 'failed' : 'started';
	}

	/** Switches for the document that asked, which hears a launch that failed; whether one started. */
	async #switchFor(
		served: ServedPort,
		version: string,
		place: DesktopRelaunchPlace | null,
	): Promise<boolean> {
		const outcome = await this.#switch(version, place);
		if (outcome === 'failed' && served.open) {
			served.port.postMessage({ type: 'desktop-window-update-failed' });
		}
		return outcome === 'started';
	}

	/** Ends a request that asked to leave; one this window did not leave for asks again the next time. */
	#settleRequest(left: boolean): void {
		this.#checking = false;
		if (!left) this.#options.stay();
	}
}

function sameOffer(
	left: DesktopWindowUpdateOffer | null,
	right: DesktopWindowUpdateOffer | null,
): boolean {
	if (left === null || right === null) return left === right;
	if (left.kind !== right.kind || left.version !== right.version) return false;
	if (left.kind === 'window' || right.kind === 'window') return true;
	if (left.kind === 'terminals-left' || right.kind === 'terminals-left') {
		return (
			left.kind === 'terminals-left' &&
			right.kind === 'terminals-left' &&
			left.hostVersion === right.hostVersion &&
			left.terminalIds.length === right.terminalIds.length &&
			left.terminalIds.every((terminalId, index) => right.terminalIds[index] === terminalId)
		);
	}
	return left.sessionVersion === right.sessionVersion && left.state === right.state;
}
