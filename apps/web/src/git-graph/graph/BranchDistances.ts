import type { GitGraphCommits } from '../../file-session';
import type { CommitIndex } from './CommitIndex';
import { distanceBetween } from './graph-queries';
import { NO_ROW } from './graph-rows';

/** How many commits each of two branches has that the other lacks. */
export interface BranchDistance {
	readonly ahead: number;
	readonly behind: number;
}

/** How far the branches of one history are apart, counted once for each two that are asked for. */
export class BranchDistances {
	readonly #commits: GitGraphCommits;
	readonly #index: CommitIndex;
	readonly #known = new Map<string, BranchDistance | null>();

	public constructor(commits: GitGraphCommits, index: CommitIndex) {
		this.#commits = commits;
		this.#index = index;
	}

	/** How far one commit is ahead of and behind another; null where the history lacks either. */
	public between(one: string, other: string): BranchDistance | null {
		const key = `${one}:${other}`;
		const known = this.#known.get(key);
		if (known !== undefined) return known;
		const [first, second] = [this.#index.rowOf(one), this.#index.rowOf(other)];
		let distance: BranchDistance | null = null;
		if (first !== NO_ROW && second !== NO_ROW) {
			const { ahead, behind } = distanceBetween(this.#commits, first, second);
			distance = { ahead: ahead.length, behind: behind.length };
		}
		this.#known.set(key, distance);
		return distance;
	}
}
