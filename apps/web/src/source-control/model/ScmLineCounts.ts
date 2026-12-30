import type { GitLineCount, GitPort } from '../../file-session';
import type { ScmGroupId, ScmResourceGroups } from './scm-resource';
import type { ScmRepositoryState } from './ScmWorkspace';

/** What each change of a repository adds and removes, by its path, in the groups Git counts. */
export type ScmRepositoryLineCounts = Readonly<
	Record<Exclude<ScmGroupId, 'merge'>, ReadonlyMap<string, GitLineCount>>
>;

interface Read {
	readonly abort: AbortController;
	/** The groups of the latest status. */
	groups: ScmResourceGroups;
	/** Whether a count of those groups has yet to start. */
	waiting: boolean;
}

/**
 * Counts the lines of the changes a view lists, after their rows show and one repository at a time.
 * A repository is counted again once a newer status replaced its groups. A count still running then
 * finishes first, however many statuses come meanwhile: ended by each of them, a count that takes
 * longer than the time between two would never answer while an Agent keeps writing. A group's rows
 * keep its last counts until new ones are here, and show none when its count fails.
 */
export class ScmLineCounts {
	readonly #changed: () => void;
	#counting = false;
	#counts: ReadonlyMap<string, ScmRepositoryLineCounts> = new Map();
	readonly #git: Pick<GitPort, 'lineCounts'>;
	readonly #reads = new Map<string, Read>();

	constructor(git: Pick<GitPort, 'lineCounts'>, changed: () => void) {
		this.#changed = changed;
		this.#git = git;
	}

	/** The latest counts of each repository followed. */
	get counts(): ReadonlyMap<string, ScmRepositoryLineCounts> {
		return this.#counts;
	}

	/** Counts these repositories and lets go of every other; none while the counts do not show. */
	follow(repositories: readonly ScmRepositoryState[]): void {
		const followed = new Set(repositories.map(({ summary }) => summary.repository));
		for (const [repository, { abort }] of this.#reads) {
			if (followed.has(repository)) continue;
			abort.abort();
			this.#reads.delete(repository);
			this.#show(repository, null);
		}
		for (const { groups, optimistic, summary } of repositories) {
			// What a change here did is counted with the status that follows it.
			if (groups === null || optimistic) continue;
			const read = this.#reads.get(summary.repository);
			if (read === undefined) {
				const abort = new AbortController();
				this.#reads.set(summary.repository, { abort, groups, waiting: true });
			} else if (read.groups !== groups) {
				read.groups = groups;
				read.waiting = true;
			}
		}
		void this.#countWaiting();
	}

	async #countWaiting(): Promise<void> {
		if (this.#counting) return;
		this.#counting = true;
		for (;;) {
			const next = [...this.#reads].find(([, { waiting }]) => waiting);
			if (next === undefined) break;
			const [repository, read] = next;
			read.waiting = false;
			// Last from now on, so that a repository that keeps changing holds up no other.
			this.#reads.delete(repository);
			this.#reads.set(repository, read);
			const counts = await this.#count(repository, read);
			if (!read.abort.signal.aborted) this.#show(repository, counts);
		}
		this.#counting = false;
	}

	/** What each group's changes add and remove, with nothing for a group whose count failed. */
	async #count(repository: string, read: Read): Promise<ScmRepositoryLineCounts> {
		const { groups } = read;
		const { signal } = read.abort;
		const group = async (
			id: keyof ScmRepositoryLineCounts,
		): Promise<ReadonlyMap<string, GitLineCount>> => {
			if (signal.aborted || groups[id].length === 0) return new Map();
			const request = { repository, staged: id === 'index' };
			const result = await this.#git.lineCounts(request, signal);
			return new Map(
				result.kind === 'error' ? [] : result.value.map((count) => [count.path, count]),
			);
		};
		const index = await group('index');
		return { index, workingTree: await group('workingTree') };
	}

	#show(repository: string, counts: ScmRepositoryLineCounts | null): void {
		if (counts === null && !this.#counts.has(repository)) return;
		const next = new Map(this.#counts);
		if (counts === null) next.delete(repository);
		else next.set(repository, counts);
		this.#counts = next;
		this.#changed();
	}
}
