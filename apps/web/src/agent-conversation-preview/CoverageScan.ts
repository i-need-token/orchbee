import type { CensusEntry } from '../agent-conversation-coverage';
import type { ConversationForm } from '../agent-conversation-policy';
import {
	TranscriptWorkerClient,
	type TranscriptRequestHandle,
	type TranscriptSummary,
} from '../agent-transcripts';
import type { TranscriptLibrary } from './TranscriptLibrary';

/** The record that holds the most of something, and how many it holds. */
interface ScannedMost {
	readonly fileId: number;
	readonly count: number;
}

/** Records of one type that landed in one place, across every record scanned. */
export interface ScannedEntry extends CensusEntry {
	readonly most: ScannedMost;
}

/** How often a form of the view's shows across every record scanned. */
export interface ScannedForm {
	readonly form: ConversationForm;
	readonly count: number;
	readonly most: ScannedMost;
}

export type CoverageScanState =
	| { readonly kind: 'idle' }
	| {
			readonly kind: 'done' | 'scanning';
			readonly done: number;
			readonly total: number;
			/** Records that could not be read. */
			readonly failed: number;
			readonly entries: readonly ScannedEntry[];
			readonly forms: readonly ScannedForm[];
	  };

/** At most this many records are read at once, each on a thread of its own. */
const MAX_READERS = 3;
/** How often the counts the page shows catch up while the scan goes on. */
const REPORT_INTERVAL_MS = 250;

/**
 * Counts what every record a person picked holds and where each type lands, on threads of its own
 * so that the page and the conversation it shows stay quick. Largest records go first, so no thread
 * is left with a large one at the end.
 */
export class CoverageScan {
	readonly #library: TranscriptLibrary;
	readonly #view: Window;
	readonly #listeners = new Set<() => void>();
	#state: CoverageScanState = { kind: 'idle' };
	#stop: (() => void) | null = null;

	constructor(library: TranscriptLibrary, view: Window) {
		this.#library = library;
		this.#view = view;
	}

	readonly state = (): CoverageScanState => this.#state;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	start(): void {
		this.cancel();
		const queue = [...this.#library.state().summaries].sort((one, other) => other.size - one.size);
		const total = queue.length;
		const counts = new Map<
			string,
			{ readonly entry: CensusEntry; count: number; most: ScannedMost }
		>();
		const forms = new Map<ConversationForm, { count: number; most: ScannedMost }>();
		let done = 0;
		let failed = 0;
		let reported = 0;
		const report = (kind: 'done' | 'scanning'): void => {
			reported = performance.now();
			const entries: ScannedEntry[] = [];
			for (const { count, entry, most } of counts.values()) {
				entries.push({ count, landing: entry.landing, most, type: entry.type });
			}
			const scanned = [...forms].map(([form, { count, most }]) => ({ count, form, most }));
			this.#set({ done, entries, failed, forms: scanned, kind, total });
		};
		const readers = Math.max(
			1,
			Math.min(MAX_READERS, Math.floor(this.#view.navigator.hardwareConcurrency / 2)),
		);
		const clients = Array.from(
			{ length: Math.min(readers, total) },
			() => new TranscriptWorkerClient(),
		);
		const requests = new Set<TranscriptRequestHandle>();
		let stopped = false;
		const stop = (): void => {
			stopped = true;
			for (const request of requests) request.cancel();
			for (const client of clients) client.dispose();
		};
		this.#stop = stop;
		const next = (client: TranscriptWorkerClient): void => {
			const summary: TranscriptSummary | undefined = queue.shift();
			if (stopped) return;
			if (summary === undefined) {
				if (done === total) {
					stop();
					this.#stop = null;
					report('done');
				}
				return;
			}
			const file = this.#library.fileOf(summary.fileId);
			if (file === undefined) {
				done += 1;
				failed += 1;
				next(client);
				return;
			}
			const request = client.census(file, summary.source, (record) => {
				requests.delete(request);
				done += 1;
				if (record === null) failed += 1;
				for (const { count, form } of record?.forms ?? []) {
					const known = forms.get(form);
					if (known === undefined) {
						forms.set(form, { count, most: { count, fileId: summary.fileId } });
						continue;
					}
					known.count += count;
					if (count > known.most.count) known.most = { count, fileId: summary.fileId };
				}
				for (const entry of record?.census ?? []) {
					const key = `${entry.landing}\u0000${entry.type}`;
					const known = counts.get(key);
					if (known === undefined) {
						counts.set(key, {
							count: entry.count,
							entry,
							most: { count: entry.count, fileId: summary.fileId },
						});
						continue;
					}
					known.count += entry.count;
					if (entry.count > known.most.count) {
						known.most = { count: entry.count, fileId: summary.fileId };
					}
				}
				if (performance.now() - reported > REPORT_INTERVAL_MS) report('scanning');
				next(client);
			});
			requests.add(request);
		};
		report(total === 0 ? 'done' : 'scanning');
		for (const client of clients) next(client);
	}

	cancel(): void {
		this.#stop?.();
		this.#stop = null;
		if (this.#state.kind === 'scanning') this.#set({ ...this.#state, kind: 'done' });
	}

	#set(state: CoverageScanState): void {
		this.#state = state;
		for (const listener of this.#listeners) listener();
	}
}
