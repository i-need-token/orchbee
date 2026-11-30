import type { FileError, GitCommitChange, GitPort } from '../../file-session';

interface ScmCommitChangesOptions {
	readonly git: GitPort;
	/** Hears each list once it is read. */
	readonly onRead: () => void;
	/** Hears a read that failed, whose list is then empty. */
	readonly onFailed: (error: FileError) => void;
}

/** The changes of the commits that tabs show, each read once from Git as it is first asked for. */
export class ScmCommitChanges {
	/** By the commits and their repository; null while its list is read. */
	readonly #lists = new Map<string, readonly GitCommitChange[] | null>();
	readonly #options: ScmCommitChangesOptions;
	#reads = new AbortController();

	constructor(options: ScmCommitChangesOptions) {
		this.#options = options;
	}

	/** A commit's changes from its parent, or from nothing without one; null until they are read. */
	list(
		repository: string,
		commit: string,
		parent: string | null,
	): readonly GitCommitChange[] | null {
		const id = `${parent ?? ''}\0${commit}\0${repository}`;
		const known = this.#lists.get(id);
		if (known !== undefined) return known;
		this.#lists.set(id, null);
		void this.#read(id, { from: parent, repository, to: commit }, this.#reads.signal);
		return null;
	}

	/** Forgets every list and stops the reads. */
	clear(): void {
		this.#reads.abort();
		this.#reads = new AbortController();
		this.#lists.clear();
	}

	async #read(
		id: string,
		range: { readonly from: string | null; readonly repository: string; readonly to: string },
		signal: AbortSignal,
	): Promise<void> {
		const { git, onFailed, onRead } = this.#options;
		const changes: GitCommitChange[] = [];
		let cursor: string | null = null;
		do {
			const result: Awaited<ReturnType<GitPort['changes']>> = await git.changes(
				cursor === null ? range : { ...range, cursor },
				signal,
			);
			if (signal.aborted) return;
			if (result.kind === 'error') {
				this.#lists.set(id, []);
				onFailed(result.error);
				onRead();
				return;
			}
			changes.push(...result.value.changes);
			({ cursor } = result.value);
		} while (cursor !== null);
		this.#lists.set(id, changes);
		onRead();
	}
}
