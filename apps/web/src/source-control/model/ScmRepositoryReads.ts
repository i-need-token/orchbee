/**
 * One read for each repository, made again for each new key, as for a newer status. That ends the
 * read before it, as does the repository's going.
 */
export class ScmRepositoryReads<Key> {
	readonly #reads = new Map<string, { readonly abort: AbortController; readonly key: Key }>();

	/** The signal of the read for `key` that starts now; null where that one has started already. */
	start(repository: string, key: Key): AbortSignal | null {
		const last = this.#reads.get(repository);
		if (last?.key === key) return null;
		last?.abort.abort();
		const abort = new AbortController();
		this.#reads.set(repository, { abort, key });
		return abort.signal;
	}

	/** Ends the reads of every repository but these, and forgets them. */
	keep(repositories: readonly string[]): void {
		for (const [repository, { abort }] of this.#reads) {
			if (repositories.includes(repository)) continue;
			abort.abort();
			this.#reads.delete(repository);
		}
	}
}
