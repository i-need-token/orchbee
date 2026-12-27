/**
 * Why an update waits on the Session: a configured command or plugin job runs in it, an older Client
 * that cannot reconnect by itself is connected, another update of it is still under way, every
 * terminal would restart, or another reason, such as an update that did not finish.
 */
export type ClientUpdateWait =
	| 'background-programs'
	| 'busy'
	| 'clients'
	| 'host-required'
	| 'other';

/**
 * Why an update stopped: it waits on the Session, reading the release feed, the download or the
 * install failed, or the newer window did not open, which a confirmed Terminal Host replacement may
 * have stopped the Session for (`session-stopped`).
 */
export type ClientUpdateStopReason =
	| ClientUpdateWait
	| 'check-failed'
	| 'download-failed'
	| 'install-failed'
	| 'launch-failed'
	| 'session-stopped';

/**
 * An update under way: its step, the whole `percent` of the download that has arrived where that is
 * known, and how many of the Session's managed machines install the version before it goes on.
 */
export interface ClientUpdateRunning {
	readonly kind: 'running';
	readonly machines: number;
	readonly percent: number | null;
	readonly step: 'downloading' | 'installing' | 'switching';
}

/**
 * Where an update stands that a person asked for or saw offered: under way, or stopped at its last
 * try, which another press tries again and the Session's Server makes by itself once what it waits
 * for ends when `movesItself`.
 */
export type ClientUpdateProgress =
	| ClientUpdateRunning
	| {
			readonly kind: 'stopped';
			readonly movesItself: boolean;
			readonly reason: ClientUpdateStopReason;
	  };
