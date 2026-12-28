import type { LiveTranscriptClient } from './LiveTranscript';
import { TranscriptWorkerClient } from './TranscriptWorkerClient';

/** How long the worker stays after its last use, as while the person goes from one Tab to the next. */
const STAYS_MS = 10_000;

/** One conversation's use of the worker, which counts from its first read until it is disposed. */
export interface TranscriptClientShare extends LiveTranscriptClient {
	dispose(): void;
}

/**
 * The worker that reads the records of all the conversations a window shows, so that none takes a
 * thread and its memory for itself. It starts with the first read and ends a little after the last
 * conversation that read is gone.
 */
export class SharedTranscriptClient {
	#client: TranscriptWorkerClient | null = null;
	#ending: ReturnType<typeof setTimeout> | null = null;
	#uses = 0;

	/** Has the worker there for a conversation that is about to be read. */
	start(): void {
		this.#started();
		if (this.#uses === 0) this.#endLater();
	}

	share(): TranscriptClientShare {
		let use: 'ended' | 'none' | 'under-way' = 'none';
		const client = (): TranscriptWorkerClient => {
			if (use === 'none') {
				use = 'under-way';
				this.#uses += 1;
			}
			return this.#started();
		};
		return {
			dispose: () => {
				const used = use === 'under-way';
				use = 'ended';
				if (!used) return;
				this.#uses -= 1;
				if (this.#uses === 0) this.#endLater();
			},
			live: (...record) => client().live(...record),
			readContent: (...content) => client().readContent(...content),
		};
	}

	dispose(): void {
		this.#stay();
		this.#client?.dispose();
		this.#client = null;
	}

	#started(): TranscriptWorkerClient {
		this.#stay();
		this.#client ??= new TranscriptWorkerClient();
		return this.#client;
	}

	#stay(): void {
		if (this.#ending !== null) clearTimeout(this.#ending);
		this.#ending = null;
	}

	#endLater(): void {
		this.#stay();
		this.#ending = setTimeout(() => this.dispose(), STAYS_MS);
	}
}
