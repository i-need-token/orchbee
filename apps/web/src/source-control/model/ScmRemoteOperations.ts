import type { FileResult } from '../../file-session';

/**
 * The background fetches that this window runs in one session, by which the Graph tells what one
 * moved.
 */
export class ScmRemoteOperations {
	/** How many background fetches run in each repository. */
	readonly #fetching = new Map<string, number>();
	readonly #listeners = new Set<(repository: string) => void>();

	/** Whether a background fetch of the repository runs. */
	isFetching(repository: string): boolean {
		return this.#fetching.has(repository);
	}

	/** Runs a background fetch of the repository, and tells the repository once one ends well. */
	async fetch<Value>(
		repository: string,
		run: () => Promise<FileResult<Value>>,
	): Promise<FileResult<Value>> {
		this.#fetching.set(repository, (this.#fetching.get(repository) ?? 0) + 1);
		try {
			const result = await run();
			if (result.kind === 'ok') {
				for (const listener of this.#listeners) listener(repository);
			}
			return result;
		} finally {
			const left = (this.#fetching.get(repository) ?? 1) - 1;
			if (left === 0) this.#fetching.delete(repository);
			else this.#fetching.set(repository, left);
		}
	}

	readonly subscribe = (listener: (repository: string) => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};
}
