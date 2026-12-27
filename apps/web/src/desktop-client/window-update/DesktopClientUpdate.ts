import {
	WorkbenchUpdateCheckModel,
	type WorkbenchClientUpdate,
	type WorkbenchUpdateCheckAction,
	type WorkbenchUpdateCheckAnswer,
	type WorkbenchUpdateCheckStatus,
	type WorkbenchUpdateCheckUnavailableReason,
	type WorkbenchUpdateInstallState,
	type WorkbenchUpdateOffer,
	type WorkbenchUpdateProgress,
} from '../../workbench';
import type { DesktopWindowUpdateClient } from './DesktopWindowUpdateClient';

interface DesktopClientUpdateOptions {
	/** One `workbench.update-check` exchange with the Session's Server. */
	readonly ask: (action: WorkbenchUpdateCheckAction) => Promise<WorkbenchUpdateCheckAnswer>;
	/** The Session names a newer version it knows and this computer has not downloaded. */
	readonly followsAvailable: boolean;
	/** The version this window runs; null where the host does not say. */
	readonly ownVersion: string | null;
	/** Why Check for updates can never run in this window; null when it can. */
	readonly unavailable: WorkbenchUpdateCheckUnavailableReason | null;
	readonly windowUpdate: DesktopWindowUpdateClient;
}

/**
 * Update as this window offers it, from the two that each know a part: Main, which reads the store,
 * installs and switches, and the Session's Server, which reads the release feed and downloads. What
 * Main offers comes first, then a newer version the Server knows and nothing has downloaded, then
 * the terminals left.
 *
 * A press on that version goes to Main, and Main's word that its download runs has this window ask
 * the Server for it, follow the run, and tell Main how it ended. A window loaded again in the middle
 * hears the same word from Main and goes on the same way.
 */
export class DesktopClientUpdate implements WorkbenchClientUpdate {
	readonly answerHostReplacement: DesktopWindowUpdateClient['answerHostReplacement'];
	readonly check: WorkbenchUpdateCheckModel;
	readonly ownVersion: string | null;
	readonly refresh: DesktopWindowUpdateClient['refresh'];
	readonly subscribeFailed: DesktopWindowUpdateClient['subscribeFailed'];
	readonly subscribeHostReplacement: DesktopWindowUpdateClient['subscribeHostReplacement'];
	readonly subscribeHostReplacementWithdrawn: DesktopWindowUpdateClient['subscribeHostReplacementWithdrawn'];
	readonly subscribeMachines: DesktopWindowUpdateClient['subscribeMachines'];
	readonly subscribeWaiting: DesktopWindowUpdateClient['subscribeWaiting'];
	/**
	 * The one run that follows Main's word that the download runs, however often Main repeats it: it
	 * goes on, or it left the version in the store, which Main has yet to read.
	 */
	#download: 'followed' | 'installed' | null = null;
	readonly #installListeners = new Set<(state: WorkbenchUpdateInstallState) => void>();
	readonly #listeners = new Set<() => void>();
	#notes: string | null = null;
	#offer: WorkbenchUpdateOffer | null = null;
	#progress: WorkbenchUpdateProgress | null = null;
	readonly #stops: readonly (() => void)[];
	readonly #windowUpdate: DesktopWindowUpdateClient;

	constructor({
		ask,
		followsAvailable,
		ownVersion,
		unavailable,
		windowUpdate,
	}: DesktopClientUpdateOptions) {
		this.answerHostReplacement = windowUpdate.answerHostReplacement;
		this.refresh = windowUpdate.refresh;
		this.subscribeFailed = windowUpdate.subscribeFailed;
		this.subscribeHostReplacement = windowUpdate.subscribeHostReplacement;
		this.subscribeHostReplacementWithdrawn = windowUpdate.subscribeHostReplacementWithdrawn;
		this.subscribeMachines = windowUpdate.subscribeMachines;
		this.subscribeWaiting = windowUpdate.subscribeWaiting;
		this.ownVersion = ownVersion;
		this.#windowUpdate = windowUpdate;
		this.check = new WorkbenchUpdateCheckModel({
			ask,
			followsAvailable,
			offer: windowUpdate,
			onDownloadEnded: (result) => {
				windowUpdate.endDownload(result);
				if (result === 'installed') {
					this.#download = 'installed';
					this.#read();
				} else if (result !== 'up-to-date') {
					for (const listener of this.#installListeners) listener('failed');
				}
			},
			// Read directly from disk, so a coalesced filesystem watch event never delays the offer.
			onStoreSettled: windowUpdate.refresh,
			unavailable,
		});
		this.#stops = [
			windowUpdate.subscribe(() => this.#follow()),
			this.check.subscribe(() => this.#read()),
		];
		this.#follow();
	}

	readonly getNotes = (): string | null => this.#notes;

	readonly getProgress = (): WorkbenchUpdateProgress | null => this.#progress;

	readonly getSnapshot = (): WorkbenchUpdateOffer | null => this.#offer;

	readonly request = (version: string): void => {
		if (this.#offer?.kind === 'available') this.#windowUpdate.requestDownload(version);
		else this.#windowUpdate.request(version);
	};

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	/** The install Main runs, and the failure of a download asked for, which leaves none to run. */
	readonly subscribeInstall = (
		listener: (state: WorkbenchUpdateInstallState) => void,
	): (() => void) => {
		const stop = this.#windowUpdate.subscribeInstall(listener);
		this.#installListeners.add(listener);
		return () => {
			stop();
			this.#installListeners.delete(listener);
		};
	};

	dispose(): void {
		for (const stop of this.#stops) stop();
		this.#listeners.clear();
		this.#installListeners.clear();
		this.check.dispose();
	}

	/** Main said what it offers: a download it shows as running is the Server's to make. */
	#follow(): void {
		const progress = this.#windowUpdate.getProgress();
		if (progress?.kind !== 'running' || progress.step !== 'downloading') this.#download = null;
		else if (this.#download === null) {
			this.#download = 'followed';
			this.check.download();
		}
		this.#read();
	}

	#read(): void {
		const offer = this.#currentOffer();
		const progress = withDownloadStage(
			this.#windowUpdate.getProgress(),
			this.#download === 'installed' ? { kind: 'installing' } : this.check.getSnapshot(),
		);
		const notes = this.#windowUpdate.getNotes();
		if (offer === this.#offer && progress === this.#progress && notes === this.#notes) return;
		this.#notes = notes;
		this.#offer = offer;
		this.#progress = progress;
		for (const listener of this.#listeners) listener();
	}

	#currentOffer(): WorkbenchUpdateOffer | null {
		const offered = this.#windowUpdate.getSnapshot();
		const version = this.check.getAvailable();
		if ((offered !== null && offered.kind !== 'terminals-left') || version === null) return offered;
		if (version === this.ownVersion) return offered;
		return this.#offer?.kind === 'available' && this.#offer.version === version
			? this.#offer
			: { kind: 'available', version };
	}
}

/**
 * Where the update stands once the Server's run of its download, `status`, is read into it: Main
 * knows only that the download runs.
 */
function withDownloadStage(
	progress: WorkbenchUpdateProgress | null,
	status: WorkbenchUpdateCheckStatus,
): WorkbenchUpdateProgress | null {
	if (progress?.kind !== 'running' || progress.step !== 'downloading') return progress;
	if (status.kind === 'downloading') return { ...progress, percent: status.percent };
	return status.kind === 'installing' ? { ...progress, step: 'installing' } : progress;
}
