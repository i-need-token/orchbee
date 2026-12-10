import {
	DesktopWindowUpdateMainMessageSchema,
	type DesktopOlderSessionStop,
	type DesktopRelaunchPlace,
	type DesktopWindowUpdateOffer,
	type DesktopWindowUpdateRendererMessage,
} from '@orchbee/desktop-client-protocol';

import type {
	WorkbenchClientUpdate,
	WorkbenchUpdateInstallState,
	WorkbenchUpdateOffer,
	WorkbenchUpdateWait,
} from '../../workbench';

/**
 * This document's window-update port: what Main offers, the newer window version it switches to,
 * the ready version a click installs, or a move of an older Session onto this window's version, or
 * nothing; the request to carry it out with the place the window shows; how a clicked install
 * runs; Main's answer when it has to wait, and how many managed machines it first waits for; the
 * Host replacement question and its withdrawal; the place it answers when Main asks for one; the
 * reload Main asks for once a confirmed Host replacement, or the Orchbee that started a Session too
 * old to join, stopped the Session; and where the restart of that Session's terminals stands, with
 * the request that opens the window where it stops.
 */
export class DesktopWindowUpdateClient implements WorkbenchClientUpdate {
	#disposed = false;
	#offer: WorkbenchUpdateOffer | null = null;
	readonly #failedListeners = new Set<(sessionStopped: boolean) => void>();
	readonly #hostReplacementListeners = new Set<() => void>();
	readonly #installListeners = new Set<(state: WorkbenchUpdateInstallState) => void>();
	readonly #listeners = new Set<() => void>();
	readonly #machinesListeners = new Set<(pending: number) => void>();
	#olderSessionStop: DesktopOlderSessionStop | null = null;
	readonly #olderSessionStopListeners = new Set<() => void>();
	readonly #port: MessagePort;
	readonly #readPlace: () => DesktopRelaunchPlace | null;
	readonly #reload: () => void;
	readonly #waitingListeners = new Set<
		(reason: WorkbenchUpdateWait, movesItself: boolean) => void
	>();
	readonly #withdrawnListeners = new Set<() => void>();

	/**
	 * `readPlace` names where the relaunched window opens, read when a switch or a place request
	 * asks; `reload` loads the document again, which starts the Session anew.
	 */
	constructor(port: MessagePort, readPlace: () => DesktopRelaunchPlace | null, reload: () => void) {
		this.#port = port;
		this.#readPlace = readPlace;
		this.#reload = reload;
		port.addEventListener('message', ({ data }) => this.#receive(data));
		port.start();
	}

	readonly getSnapshot = (): WorkbenchUpdateOffer | null => this.#offer;

	/**
	 * Asks Main to read the offer again: the release store from disk once an update check settles,
	 * and the terminals left on older Hosts once the window restarted some.
	 */
	readonly refresh = (): void => {
		if (this.#disposed) return;
		const message: DesktopWindowUpdateRendererMessage = {
			type: 'desktop-window-update-refresh',
		};
		this.#port.postMessage(message);
	};

	readonly request = (version: string): void => {
		if (this.#disposed) return;
		const message: DesktopWindowUpdateRendererMessage = {
			place: this.#readPlace(),
			type: 'desktop-window-update-requested',
			version,
		};
		this.#port.postMessage(message);
	};

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	/** Answers the Host replacement question Main asked: whether every terminal may restart. */
	readonly answerHostReplacement = (confirmed: boolean): void => {
		if (this.#disposed) return;
		const message: DesktopWindowUpdateRendererMessage = {
			confirmed,
			type: 'desktop-window-update-host-replacement-answer',
		};
		this.#port.postMessage(message);
	};

	readonly subscribeHostReplacement = (listener: () => void): (() => void) => {
		this.#hostReplacementListeners.add(listener);
		return () => this.#hostReplacementListeners.delete(listener);
	};

	readonly subscribeHostReplacementWithdrawn = (listener: () => void): (() => void) => {
		this.#withdrawnListeners.add(listener);
		return () => this.#withdrawnListeners.delete(listener);
	};

	readonly subscribeFailed = (listener: (sessionStopped: boolean) => void): (() => void) => {
		this.#failedListeners.add(listener);
		return () => this.#failedListeners.delete(listener);
	};

	readonly subscribeInstall = (
		listener: (state: WorkbenchUpdateInstallState) => void,
	): (() => void) => {
		this.#installListeners.add(listener);
		return () => this.#installListeners.delete(listener);
	};

	readonly subscribeWaiting = (
		listener: (reason: WorkbenchUpdateWait, movesItself: boolean) => void,
	): (() => void) => {
		this.#waitingListeners.add(listener);
		return () => this.#waitingListeners.delete(listener);
	};

	readonly subscribeMachines = (listener: (pending: number) => void): (() => void) => {
		this.#machinesListeners.add(listener);
		return () => this.#machinesListeners.delete(listener);
	};

	/** Where the restart of a too-old Session's terminals stands, or null while Main offers none. */
	readonly getOlderSessionStop = (): DesktopOlderSessionStop | null => this.#olderSessionStop;

	readonly subscribeOlderSessionStop = (listener: () => void): (() => void) => {
		this.#olderSessionStopListeners.add(listener);
		return () => this.#olderSessionStopListeners.delete(listener);
	};

	/** Asks Main to open the window where the Orchbee that started the Session stops it. */
	readonly stopOlderSession = (): void => {
		if (this.#disposed) return;
		const message: DesktopWindowUpdateRendererMessage = {
			type: 'desktop-window-update-older-session-stop',
		};
		this.#port.postMessage(message);
	};

	dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		this.#failedListeners.clear();
		this.#hostReplacementListeners.clear();
		this.#installListeners.clear();
		this.#listeners.clear();
		this.#machinesListeners.clear();
		this.#olderSessionStopListeners.clear();
		this.#waitingListeners.clear();
		this.#withdrawnListeners.clear();
		this.#port.close();
	}

	/** Answers Main's place request with the place the window shows, naming the request it answers. */
	#answerPlace(requestId: string): void {
		const message: DesktopWindowUpdateRendererMessage = {
			place: this.#readPlace(),
			requestId,
			type: 'desktop-window-update-place',
		};
		this.#port.postMessage(message);
	}

	#receive(data: unknown): void {
		const message = DesktopWindowUpdateMainMessageSchema.safeParse(data);
		if (this.#disposed || !message.success) return;
		if (message.data.type === 'desktop-window-update-place-requested') {
			this.#answerPlace(message.data.requestId);
			return;
		}
		if (message.data.type === 'desktop-window-update-failed') {
			const { sessionStopped } = message.data;
			for (const listener of this.#failedListeners) listener(sessionStopped);
			return;
		}
		if (message.data.type === 'desktop-window-update-host-replacement') {
			for (const listener of this.#hostReplacementListeners) listener();
			return;
		}
		if (message.data.type === 'desktop-window-update-host-replacement-withdrawn') {
			for (const listener of this.#withdrawnListeners) listener();
			return;
		}
		if (message.data.type === 'desktop-window-update-install') {
			const { state } = message.data;
			for (const listener of this.#installListeners) listener(state);
			return;
		}
		if (message.data.type === 'desktop-window-update-waiting') {
			const { movesItself, reason } = message.data;
			for (const listener of this.#waitingListeners) listener(reason, movesItself);
			return;
		}
		if (message.data.type === 'desktop-window-update-machines') {
			for (const listener of this.#machinesListeners) listener(message.data.pending);
			return;
		}
		if (message.data.type === 'desktop-window-update-reload') {
			this.#reload();
			return;
		}
		if (message.data.type === 'desktop-window-update-older-session') {
			this.#olderSessionStop = message.data.stop;
			for (const listener of this.#olderSessionStopListeners) listener();
			return;
		}
		const offer = projectOffer(message.data.offer);
		if (sameOffer(offer, this.#offer)) return;
		this.#offer = offer;
		for (const listener of this.#listeners) listener();
	}
}

/**
 * Main's offer as the Workbench reads it: a newer window to switch to and a ready version to
 * install are both a newer version of this Client.
 */
function projectOffer(offer: DesktopWindowUpdateOffer | null): WorkbenchUpdateOffer | null {
	if (offer === null) return null;
	return offer.kind === 'window' || offer.kind === 'install'
		? { kind: 'client', version: offer.version }
		: offer;
}

function sameOffer(left: WorkbenchUpdateOffer | null, right: WorkbenchUpdateOffer | null): boolean {
	if (left === null || right === null) return left === right;
	if (left.kind !== right.kind || left.version !== right.version) return false;
	if (left.kind === 'client' || right.kind === 'client') return true;
	if (left.kind === 'terminals-left' || right.kind === 'terminals-left') {
		return (
			left.kind === 'terminals-left' &&
			right.kind === 'terminals-left' &&
			left.hostVersion === right.hostVersion &&
			left.terminalIds.length === right.terminalIds.length &&
			left.terminalIds.every((terminalId, index) => right.terminalIds[index] === terminalId)
		);
	}
	return (
		left.sessionVersion === right.sessionVersion &&
		left.state === right.state &&
		left.movesItself === right.movesItself
	);
}
