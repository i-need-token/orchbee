import type {
	GitCommitDetails,
	GitComparedChange,
	GitGraph,
	GitGraphCommits,
	GitGraphRemote,
	GitMergePreview,
	GitReflogEntry,
	GitWorktree,
} from '../git-port';
import { memoryDigest } from './memory-content';

/** A commit as a test or the demo writes it; what it leaves out is the same each time. */
export interface MemoryGitCommit {
	readonly authorEmail?: string | undefined;
	readonly authorName?: string | undefined;
	/** Absent, when it was committed. */
	readonly authorTimeMs?: number | undefined;
	/** What it changed in its first parent; a merge that does not say brought in what its others did. */
	readonly changes?: readonly GitComparedChange[] | undefined;
	/** Absent, an hour after the commit listed below it. */
	readonly commitTimeMs?: number | undefined;
	/** Absent, its author's. */
	readonly committerEmail?: string | undefined;
	readonly committerName?: string | undefined;
	/** Absent, its name. */
	readonly message?: string | undefined;
	/** Any word, such as `a` or `before-merge`, which `memoryCommitName` makes a full name of. */
	readonly name: string;
	readonly notes?: string | undefined;
	/** Its parents' names, first parent first; one the history does not list was not reached. */
	readonly parents?: readonly string[] | undefined;
}

interface MemoryGitReference {
	readonly commit: string;
	/** Whether the branch follows a remote one that is gone. */
	readonly gone?: boolean | undefined;
	/** Makes a tag an annotated one, by whoever made its commit. */
	readonly message?: string | undefined;
	/** The full name, such as `refs/heads/main`. */
	readonly name: string;
	/** The full name of the remote branch a branch follows. */
	readonly upstream?: string | undefined;
	readonly worktree?: string | undefined;
}

/** A stash as a commit on its base, made when that was unless it says. */
interface MemoryGitStash extends Omit<MemoryGitCommit, 'parents'> {
	/** The commit it was made on. */
	readonly base: string;
	/** The commit that holds its untracked files, which it adds. */
	readonly untracked?: Omit<MemoryGitCommit, 'parents'> | undefined;
}

/**
 * A repository's history as a test or the demo writes it, and what else `files-graph` reads of the
 * repository. Any commit may be named by a word, and any path is a whole one, as a Server gives it.
 */
export interface MemoryGitHistory {
	/** In any order, though a commit without a time takes one after those listed below it. */
	readonly commits: readonly MemoryGitCommit[];
	/** The full name of the branch HEAD is on, `refs/heads/main` if absent, or else its commit. */
	readonly head?: string | undefined;
	/** What a merge, a pick or a revert would run into; absent, nothing. */
	readonly mergePreview?: GitMergePreview | undefined;
	/** Whether older commits than the ones listed were left out. */
	readonly more?: boolean | undefined;
	/** Where `HEAD` and branches were, by full name, the latest first. */
	readonly reflogs?: Readonly<Record<string, readonly GitReflogEntry[]>> | undefined;
	readonly refs?: readonly MemoryGitReference[] | undefined;
	readonly refsTruncated?: boolean | undefined;
	readonly remotes?: readonly GitGraphRemote[] | undefined;
	readonly shallow?: boolean | undefined;
	/** The newest first, as `git stash list` numbers them. */
	readonly stashes?: readonly MemoryGitStash[] | undefined;
	/** What the working tree changed since HEAD in the files Git follows. */
	readonly uncommitted?: readonly GitComparedChange[] | undefined;
	readonly visited?: GitGraph['visited'] | undefined;
	/** Absent, the repository's folder alone. */
	readonly worktrees?: readonly GitWorktree[] | undefined;
}

/** A commit with everything said; `changes` is null for a merge that does not say. */
export interface MemoryCommit extends Omit<GitCommitDetails, 'statistics'> {
	readonly changes: readonly GitComparedChange[] | null;
}

/** A history with everything said, under full names. */
export interface MemoryGitFacts {
	/** As the history lists them. */
	readonly commits: readonly MemoryCommit[];
	/** What a graph says besides the rows of its walk. */
	readonly graph: Omit<GitGraph, 'commits' | 'kind' | 'more' | 'state'>;
	/** The commits of the stashes, which no walk lists. */
	readonly stashed: readonly MemoryCommit[];
}

const NAME_DIGITS = 40;
const FULL_NAME = /^(?:[\da-f]{40}|[\da-f]{64})$/u;
const DIGITS = /^[\da-f]+$/u;
const AUTHOR = { email: 'ada@example.com', name: 'Ada Lovelace' };
const FIRST_COMMIT_MS = Date.UTC(2026, 0, 1);
const HOUR_MS = 60 * 60 * 1000;

function digest(text: string): string {
	return memoryDigest({ bom: false, content: text, encoding: null, mtimeMs: 0 });
}

/**
 * The full object name a word stands for in a memory history, the same each time, by which a test
 * looks its commit up. A word of hexadecimal digits starts its name, so `c8e41b0` is also how it
 * shows; a full name stands for itself.
 */
export function memoryCommitName(word: string): string {
	if (FULL_NAME.test(word)) return word;
	return `${DIGITS.test(word) ? word : ''}${digest(word)}`.slice(0, NAME_DIGITS);
}

function commitOf(commit: MemoryGitCommit, timeMs: number): MemoryCommit {
	const { authorEmail = AUTHOR.email, authorName = AUTHOR.name, parents = [] } = commit;
	const { commitTimeMs = timeMs } = commit;
	return {
		authorEmail,
		authorName,
		authorTimeMs: commit.authorTimeMs ?? commitTimeMs,
		changes: commit.changes ?? (parents.length > 1 ? null : []),
		commit: memoryCommitName(commit.name),
		commitTimeMs,
		committerEmail: commit.committerEmail ?? authorEmail,
		committerName: commit.committerName ?? authorName,
		message: commit.message ?? commit.name,
		messageTruncated: false,
		notes: commit.notes ?? null,
		parents: parents.map(memoryCommitName),
	};
}

/** Says everything a history leaves out. */
export function memoryGitFacts(history: MemoryGitHistory): MemoryGitFacts {
	const { head = 'refs/heads/main', refs = [], stashes = [] } = history;
	const commits = history.commits.map((commit, row) =>
		commitOf(commit, FIRST_COMMIT_MS + (history.commits.length - 1 - row) * HOUR_MS),
	);
	const times = new Map(commits.map(({ commit, commitTimeMs }) => [commit, commitTimeMs]));
	if (times.size < commits.length) throw new Error('Two commits of a history share a name.');
	const stashed = stashes.map(({ base, untracked, ...stash }) => {
		const timeMs = stash.commitTimeMs ?? times.get(memoryCommitName(base)) ?? 0;
		return {
			base: memoryCommitName(base),
			commit: commitOf({ ...stash, parents: [base] }, timeMs),
			untracked: untracked === undefined ? null : commitOf(untracked, timeMs),
		};
	});
	const branch = head.startsWith('refs/') ? head : null;
	const at = branch === null ? head : refs.find(({ name }) => name === branch)?.commit;
	return {
		commits,
		graph: {
			head: { branch, commit: at === undefined ? null : memoryCommitName(at) },
			refs: refs
				.map(({ commit, gone, message, name, upstream, worktree }) => ({
					commit: memoryCommitName(commit),
					gone: gone === true,
					name,
					object: message === undefined ? null : memoryCommitName(name),
					timeMs: times.get(memoryCommitName(commit)) ?? 0,
					upstream: upstream ?? null,
					worktree: worktree ?? null,
				}))
				.sort((one, other) => (one.name < other.name ? -1 : 1)),
			refsTruncated: history.refsTruncated === true,
			remotes: history.remotes ?? [],
			shallow: history.shallow === true,
			stashes: stashed.map(({ base, commit, untracked }, index) => ({
				base,
				commit: commit.commit,
				index,
				message: commit.message,
				timeMs: commit.commitTimeMs,
				untracked: untracked?.commit ?? null,
			})),
			visited: history.visited ?? [],
		},
		stashed: stashed.flatMap(({ commit, untracked }) =>
			untracked === null ? [commit] : [commit, untracked],
		),
	};
}

function graphCommits(commits: readonly MemoryCommit[]): GitGraphCommits {
	const digits = commits[0]?.commit.length ?? NAME_DIGITS;
	if (commits.some(({ commit }) => commit.length !== digits)) {
		throw new Error('The commits of a history have names of two lengths.');
	}
	const names = commits.map(({ commit }) => commit).join('');
	const rows = new Map(commits.map(({ commit }, row) => [commit, row]));
	const parentStarts = new Int32Array(commits.length + 1);
	for (const [row, { parents }] of commits.entries()) {
		parentStarts[row + 1] = (parentStarts[row] ?? 0) + parents.length;
	}
	return {
		count: commits.length,
		nameLength: digits / 2,
		names: Uint8Array.from({ length: names.length / 2 }, (_, at) =>
			Number.parseInt(names.slice(at * 2, at * 2 + 2), 16),
		),
		parents: Int32Array.from(
			commits.flatMap(({ parents }) => parents.map((parent) => rows.get(parent) ?? -1)),
		),
		parentStarts,
		times: Float64Array.from(commits, ({ commitTimeMs }) => Math.floor(commitTimeMs / 1000)),
	};
}

/** The graph whose walk listed these commits, and left older ones out if there are `more`. */
export function memoryWalkGraph(
	{ graph }: MemoryGitFacts,
	listed: readonly MemoryCommit[],
	more: boolean,
): GitGraph {
	// A visit alone is no other state, as for a Server.
	const { visited: _visited, ...stated } = graph;
	const rows = listed.map(({ commit, parents }) => [commit, ...parents]);
	return {
		...graph,
		commits: graphCommits(listed),
		kind: 'graph',
		more,
		state: digest(JSON.stringify([stated, more, rows])),
	};
}

/**
 * The graph of a history, its rows as the history lists them. Its commits have the full names that
 * `memoryCommitName` gives for the words of the history; equal histories have one `state`.
 *
 * @internal For tests; no production code makes a graph from a history that was written down.
 */
export function memoryGitGraph(history: MemoryGitHistory): GitGraph {
	const facts = memoryGitFacts(history);
	return memoryWalkGraph(facts, facts.commits, history.more === true);
}
