import type { FileResult } from '../../file-session';

/** An operation on a remote that this window ran and that ended without a failure. */
interface ScmRemoteOperation {
	/** Autofetch ran it, and nothing shows of it. */
	readonly background: boolean;
	readonly repository: string;
}

/**
 * The operations on remotes that this window runs in one session, which autofetch asks its question
 * after and the Graph tells a background fetch's changes by.
 */
export class ScmRemoteOperations {
	/** How many background fetches run in each repository. */
	readonly #fetching = new Map<string, number>();
	readonly #listeners = new Set<(operation: ScmRemoteOperation) => void>();

	/** Whether a background fetch of the repository runs. */
	isFetching(repository: string): boolean {
		return this.#fetching.has(repository);
	}

	/** Runs a background fetch of the repository. */
	async fetch<Value>(
		repository: string,
		run: () => Promise<FileResult<Value>>,
	): Promise<FileResult<Value>> {
		this.#fetching.set(repository, (this.#fetching.get(repository) ?? 0) + 1);
		try {
			const result = await run();
			if (result.kind === 'ok') this.#tell({ background: true, repository });
			return result;
		} finally {
			const left = (this.#fetching.get(repository) ?? 1) - 1;
			if (left === 0) this.#fetching.delete(repository);
			else this.#fetching.set(repository, left);
		}
	}

	/** Tells that an operation the person asked for ended without a failure. */
	ran(repository: string): void {
		this.#tell({ background: false, repository });
	}

	readonly subscribe = (listener: (operation: ScmRemoteOperation) => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	#tell(operation: ScmRemoteOperation): void {
		for (const listener of this.#listeners) listener(operation);
	}
}
