import {
	measureMountedTerminalGeometry,
	type TerminalPresentationConfiguration,
} from '@orchbee/terminal';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { TerminalPresentationConfigurationSource } from '../../../terminal-presentation';
import {
	isTerminalThemePresentationSource,
	type TerminalThemePresentationParticipant,
} from '../../../terminal-settings';
import type {
	TerminalProjectionClient,
	TerminalProjectionRequest,
} from '../../terminal-projection';

type MeasureMountedTerminalGeometry = typeof measureMountedTerminalGeometry;

/**
 * What a mounted root's geometry follows while none fits it: the root's size, heard by one observer
 * for the whole wait, and the presentation configuration. An observer reports the size it starts
 * with, even one that has not changed, as a root hidden by a folded or maximized-over Area keeps its
 * full width or height; a new observer for each try would start another within the same delivery
 * each frame, which the browser reports as a resize loop for as long as the root stays so.
 */
class MountedSurfaceChanges {
	#heard = false;
	#frame: number | undefined;
	readonly #observer: ResizeObserver | undefined;
	readonly #stopConfiguration: () => void;
	readonly #view: Window | null;
	#wake: (() => void) | undefined;

	constructor(root: HTMLElement, configurationSource: TerminalPresentationConfigurationSource) {
		this.#view = root.ownerDocument.defaultView;
		this.#stopConfiguration = configurationSource.subscribe(() => this.#hear());
		if (typeof ResizeObserver === 'function') {
			this.#observer = new ResizeObserver(() => this.#hear());
			this.#observer.observe(root);
		}
	}

	/** Resolves true at the next change, at once for one heard since the last, and false on abort. */
	next(signal: AbortSignal): Promise<boolean> {
		return new Promise((resolve, reject) => {
			const settle = (): void => {
				this.#wake = undefined;
				if (this.#frame !== undefined) this.#view?.cancelAnimationFrame(this.#frame);
				this.#frame = undefined;
				signal.removeEventListener('abort', handleAbort);
			};
			const handleAbort = (): void => {
				settle();
				resolve(false);
			};
			if (signal.aborted) {
				resolve(false);
				return;
			}
			if (this.#heard) {
				this.#heard = false;
				resolve(true);
				return;
			}
			signal.addEventListener('abort', handleAbort, { once: true });
			this.#wake = () => {
				settle();
				this.#heard = false;
				resolve(true);
			};
			if (this.#observer !== undefined) return;
			// Without an observer, each frame is a change.
			if (this.#view !== null && typeof this.#view.requestAnimationFrame === 'function') {
				this.#frame = this.#view.requestAnimationFrame(() => this.#hear());
				return;
			}
			settle();
			reject(new Error('Mounted terminal geometry observation is unavailable.'));
		});
	}

	stop(): void {
		this.#observer?.disconnect();
		this.#stopConfiguration();
		this.#wake = undefined;
		if (this.#frame !== undefined) this.#view?.cancelAnimationFrame(this.#frame);
		this.#frame = undefined;
	}

	#hear(): void {
		this.#heard = true;
		this.#wake?.();
	}
}

/** Owns mounted-geometry acquisition and the matching projection-open request. */
export class MountedTerminalProjectionRequest implements TerminalProjectionRequest {
	readonly #abortController = new AbortController();
	readonly #client: Pick<TerminalProjectionClient, 'open'>;
	readonly #configurationSource: TerminalPresentationConfigurationSource;
	#delegate: TerminalProjectionRequest | undefined;
	#initialConfiguration: TerminalPresentationConfiguration | undefined;
	readonly #measureGeometry: MeasureMountedTerminalGeometry;
	readonly #presentationId: TerminalPresentationId;
	#released = false;
	readonly #root: HTMLDivElement;
	readonly result: TerminalProjectionRequest['result'];

	constructor(
		root: HTMLDivElement | null,
		presentationId: TerminalPresentationId,
		client: Pick<TerminalProjectionClient, 'open'>,
		configurationSource: TerminalPresentationConfigurationSource,
		measureGeometry: MeasureMountedTerminalGeometry = measureMountedTerminalGeometry,
	) {
		if (root === null) throw new Error('The terminal viewport is not mounted.');
		this.#root = root;
		this.#presentationId = presentationId;
		this.#client = client;
		this.#configurationSource = configurationSource;
		this.#measureGeometry = measureGeometry;
		this.result = this.#measureAndOpen();
	}

	release(): void {
		if (this.#released) return;
		this.#released = true;
		this.#abortController.abort();
		this.#delegate?.release();
	}

	takePresentationConfigurationSource(): TerminalPresentationConfigurationSource {
		const initial = this.#initialConfiguration;
		if (initial === undefined) {
			throw new Error('Mounted terminal geometry has not been prepared.');
		}
		this.#initialConfiguration = undefined;
		const source = this.#configurationSource;
		return {
			current: () => initial,
			...(isTerminalThemePresentationSource(source)
				? {
						registerThemeParticipant: (participant: TerminalThemePresentationParticipant) =>
							source.registerThemeParticipant(participant),
					}
				: {}),
			subscribe: (listener) => {
				const unsubscribe = source.subscribe(listener);
				const latest = source.current();
				if (latest !== initial) listener(latest);
				return unsubscribe;
			},
		};
	}

	async #measureAndOpen(): TerminalProjectionRequest['result'] {
		const signal = this.#abortController.signal;
		let changes: MountedSurfaceChanges | undefined;
		try {
			while (true) {
				if (signal.aborted) throw this.#measurementReleased();
				const configuration = this.#configurationSource.current();
				const geometry = await this.#measureGeometry(this.#root, configuration);
				if (signal.aborted) throw this.#measurementReleased();
				if (geometry === undefined) {
					changes ??= new MountedSurfaceChanges(this.#root, this.#configurationSource);
					if (!(await changes.next(signal))) throw this.#measurementReleased();
					continue;
				}
				changes?.stop();
				changes = undefined;
				this.#initialConfiguration = configuration;
				const delegate = this.#client.open(this.#presentationId, geometry);
				this.#delegate = delegate;
				if (this.#released) delegate.release();
				return await delegate.result;
			}
		} finally {
			changes?.stop();
		}
	}

	#measurementReleased(): Error {
		return new Error('Terminal projection measurement was released.');
	}
}
