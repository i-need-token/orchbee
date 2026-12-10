/**
 * Why an update waits on the Session: a configured command or plugin job runs in it, an older Client
 * that cannot reconnect by itself is connected, another update of it is still under way, every
 * terminal would restart, or another reason, such as an update that did not finish.
 */
export type WorkbenchUpdateWait =
	| 'background-programs'
	| 'busy'
	| 'clients'
	| 'host-required'
	| 'other';

/** Why the Session's move onto this Client's version waits, or `updating` while it runs. */
type WorkbenchSessionUpdateState = WorkbenchUpdateWait | 'updating';

/** Where a clicked install of the ready version stands: running, done, or failed. */
export type WorkbenchUpdateInstallState = 'failed' | 'installed' | 'installing';

/**
 * What Update offers: a newer `version` of this Client, which the host installs or switches to, or,
 * while the Session's Server runs the older `sessionVersion`, a move of the Session onto this
 * Client's own `version`, which that Server makes by itself once what it waits for ends when
 * `movesItself`. With nothing for Update to offer, the host names the terminals left
 * instead: the Session runs `version`, but the product terminals `terminalIds` still run on
 * Terminal Hosts as old as `hostVersion`, which no Update moves and only restarting them does.
 */
export type WorkbenchUpdateOffer =
	| { readonly kind: 'client'; readonly version: string }
	| {
			readonly kind: 'session';
			readonly movesItself: boolean;
			readonly sessionVersion: string;
			readonly state: WorkbenchSessionUpdateState;
			readonly version: string;
	  }
	| {
			readonly hostVersion: string;
			readonly kind: 'terminals-left';
			readonly terminalIds: readonly string[];
			readonly version: string;
	  };

/**
 * A newer version of this Client that its host installs or switches to while the Session's
 * terminals keep running, or a move of an older Session onto this Client's version that the host
 * could not make by itself, and the host's answer when either has to wait. A host without one
 * offers no Update.
 */
export interface WorkbenchClientUpdate {
	/**
	 * Check for updates, where the Session can run its automatic-update job on request; its result
	 * reaches this offer as any installed version does.
	 */
	readonly check?: WorkbenchUpdateCheck | undefined;
	/** What is offered now, or null while nothing is. */
	readonly getSnapshot: () => WorkbenchUpdateOffer | null;
	/** Asks the host to carry out the offer whose `version` this names. */
	readonly request: (version: string) => void;
	readonly subscribe: (listener: () => void) => () => void;
	/**
	 * Calls back each time a switch fails to launch the newer window, saying whether a confirmed
	 * Host replacement had stopped the Session first, which Reconnect starts again.
	 */
	readonly subscribeFailed?:
		| ((listener: (sessionStopped: boolean) => void) => () => void)
		| undefined;
	/** Calls back as a clicked install of the ready version runs and ends. */
	readonly subscribeInstall?:
		| ((listener: (state: WorkbenchUpdateInstallState) => void) => () => void)
		| undefined;
	/**
	 * Calls back each time an update waits, with why, and whether the Session's Server moves the
	 * Session by itself once that ends.
	 */
	readonly subscribeWaiting: (
		listener: (reason: WorkbenchUpdateWait, movesItself: boolean) => void,
	) => () => void;
	/**
	 * Calls back while a request first waits for the Session's managed machines to install the
	 * version, with how many still do, and with 0 once none does or the wait ended.
	 */
	readonly subscribeMachines?: ((listener: (pending: number) => void) => () => void) | undefined;
	/**
	 * Calls back when a requested switch needs a new Terminal Host, which restarts every terminal;
	 * the window asks the person and answers with {@link answerHostReplacement}.
	 */
	readonly subscribeHostReplacement?: ((listener: () => void) => () => void) | undefined;
	/**
	 * Calls back when the host withdraws its Host replacement question, or finds after the person's
	 * confirmation that nothing restarts, since the Session runs the version by now.
	 */
	readonly subscribeHostReplacementWithdrawn?: ((listener: () => void) => () => void) | undefined;
	readonly answerHostReplacement?: ((confirmed: boolean) => void) | undefined;
	/** Reads the offer again, as once the window restarted terminals left on older Hosts. */
	readonly refresh?: (() => void) | undefined;
}

/**
 * Why Check for updates cannot run, in the order it is decided: a development build of the window,
 * an installation with no release store or window update (or a Session Server that runs no update
 * job), or a Session whose handshake lacks the request.
 */
export type WorkbenchUpdateCheckUnavailableReason = 'development' | 'installation' | 'session';

/**
 * The phase of a run of the Session Server's update job that a failure ended in: reading the release
 * feed and the store, downloading, or installing.
 */
export type WorkbenchUpdatePhase = 'check' | 'download' | 'install';

/**
 * What Check for updates shows: a run queued or reading the feed, downloading `version` with the
 * whole `percent` of everything it downloads that has arrived, or installing, and how a run this
 * window asked for ended.
 */
export type WorkbenchUpdateCheckStatus =
	| { readonly kind: 'checking' | 'idle' | 'installing' | 'up-to-date' }
	| { readonly kind: 'downloading'; readonly percent: number; readonly version: string }
	| { readonly kind: 'failed'; readonly phase: WorkbenchUpdatePhase }
	| { readonly kind: 'unavailable'; readonly reason: WorkbenchUpdateCheckUnavailableReason };

/**
 * What one `workbench.update-check` exchange came to: where the Session Server's job stands, how its
 * last run ended, or `not-answered` when the answer was refused, lost, late, or unreadable. Only a
 * Session that lists `update-phases` answers a download or an install, and names the phase of a
 * failure; another one's failure reads as the check's.
 */
export type WorkbenchUpdateCheckAnswer =
	| {
			readonly kind:
				| 'checking'
				| 'idle'
				| 'installed'
				| 'installing'
				| 'not-answered'
				| 'unavailable'
				| 'up-to-date';
	  }
	| {
			readonly kind: 'downloading';
			readonly receivedBytes: number;
			readonly totalBytes: number;
			readonly version: string;
	  }
	| { readonly kind: 'run-failed'; readonly phase: WorkbenchUpdatePhase };

/**
 * Check for updates: asks the Session Server to run its automatic-update job now. A status shows
 * only a check this window started; a background run shows nothing but its offer.
 */
export interface WorkbenchUpdateCheck {
	readonly getSnapshot: () => WorkbenchUpdateCheckStatus;
	/** Check for updates was pressed. */
	readonly start: () => void;
	/**
	 * A surface shows the status from now until the returned call; while one does and a run is
	 * queued or under way, the status is read about once a second.
	 */
	readonly show: () => () => void;
	readonly subscribe: (listener: () => void) => () => void;
}
