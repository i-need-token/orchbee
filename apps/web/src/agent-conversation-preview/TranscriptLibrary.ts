import {
	transcriptFileRoles,
	type PickedTranscriptFile,
	type TranscriptRequestHandle,
	type TranscriptSummary,
	type TranscriptWorkerClient,
} from '../agent-transcripts';

export interface TranscriptLibraryState {
	/** Whether a person picked anything yet. */
	readonly picked: boolean;
	readonly summaries: readonly TranscriptSummary[];
	/** How many of the picked transcripts have been read for the list, of how many. */
	readonly done: number;
	readonly total: number;
	/** Whether reading them stopped partway. */
	readonly failed: boolean;
}

const EMPTY: TranscriptLibraryState = {
	done: 0,
	failed: false,
	picked: false,
	summaries: [],
	total: 0,
};

/**
 * The Agent records a person picked on this computer: the files, by the id the reader knows each by,
 * and a summary of each conversation among them, which the reader lists in batches.
 */
export class TranscriptLibrary {
	readonly #client: TranscriptWorkerClient;
	readonly #listeners = new Set<() => void>();
	#files = new Map<number, File>();
	#request: TranscriptRequestHandle | null = null;
	#state = EMPTY;

	constructor(client: TranscriptWorkerClient) {
		this.#client = client;
	}

	readonly state = (): TranscriptLibraryState => this.#state;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	fileOf(fileId: number): File | undefined {
		return this.#files.get(fileId);
	}

	/**
	 * Takes in place of what was picked before the files a person picked, by the path each has in a
	 * folder they picked, or by its name alone, and lists the conversations among them.
	 */
	pick(files: readonly File[]): void {
		this.#request?.cancel();
		const roles = transcriptFileRoles(
			files.map((file) => (file.webkitRelativePath === '' ? file.name : file.webkitRelativePath)),
		);
		const picked: PickedTranscriptFile[] = [];
		for (const [fileId, file] of files.entries()) {
			const role = roles[fileId] ?? null;
			if (role !== null) picked.push({ file, fileId, role });
		}
		this.#files = new Map(picked.map(({ file, fileId }) => [fileId, file]));
		let summaries: readonly TranscriptSummary[] = [];
		this.#set({
			done: 0,
			failed: false,
			picked: true,
			summaries,
			total: picked.filter(({ role }) => role.kind === 'transcript').length,
		});
		const request = this.#client.summarize(picked, {
			failed: () => {
				if (this.#request === request) this.#set({ ...this.#state, failed: true });
			},
			summaries: (batch, done, total) => {
				if (this.#request !== request) return;
				summaries = [...summaries, ...batch];
				this.#set({ done, failed: false, picked: true, summaries, total });
			},
		});
		this.#request = request;
	}

	#set(state: TranscriptLibraryState): void {
		this.#state = state;
		for (const listener of this.#listeners) listener();
	}
}
