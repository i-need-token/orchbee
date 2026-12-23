import type { FileError, FileResult } from '../file-error';
import type {
	GitCommitDetails,
	GitComparedChange,
	GitMergePreview,
	GitPort,
	GitStatistics,
} from '../git-port';
import {
	type MemoryCommit,
	type MemoryGitFacts,
	type MemoryGitHistory,
	memoryCommitName,
	memoryGitFacts,
	memoryWalkGraph,
} from './memory-git-history';

type Read = 'commits' | 'compare' | 'findCommits' | 'graph' | 'reflog' | 'tagDetails' | 'worktrees';
type Request<Name extends Read> = Parameters<GitPort[Name]>[0];
type Answer<Name extends Read> = Awaited<ReturnType<GitPort[Name]>>;

/** A file that changed, by its path before and after; null where there was or is none. */
interface ChangedFile {
	after: string | null;
	readonly before: string | null;
	deletions: number | null;
	insertions: number | null;
}

function failure<Value>(code: FileError['code']): FileResult<Value> {
	return { error: { code }, kind: 'error' };
}

function ok<Value>(value: Value): FileResult<Value> {
	return { kind: 'ok', value };
}

/** Counted lines together; null as soon as one is of a binary file. */
function sum(one: number | null, other: number | null): number | null {
	return one === null || other === null ? null : one + other;
}

/** What takes a change back. */
function undone(change: GitComparedChange): GitComparedChange {
	const { deletions, insertions, original, path, type } = change;
	const lines = { deletions: insertions, insertions: deletions };
	switch (type) {
		case 'added':
			return { ...lines, original: null, path, type: 'deleted' };
		case 'deleted':
			return { ...lines, original: null, path, type: 'added' };
		case 'modified':
			return { ...lines, original: null, path, type };
		case 'renamed':
			return { ...lines, original: path, path: original ?? path, type };
	}
}

/** What changes made one after another come to; from nothing, every file they leave is an added one. */
function together(
	changes: readonly GitComparedChange[],
	fromNothing: boolean,
): GitComparedChange[] {
	const files: ChangedFile[] = [];
	const held = new Map<string, ChangedFile>();
	for (const { deletions, insertions, original, path, type } of changes) {
		const from = original ?? path;
		let file = type === 'added' ? undefined : held.get(from);
		if (file === undefined) {
			const before = fromNothing || type === 'added' ? null : from;
			file = { after: null, before, deletions: 0, insertions: 0 };
			files.push(file);
		}
		held.delete(from);
		file.after = type === 'deleted' ? null : path;
		if (file.after !== null) held.set(file.after, file);
		file.deletions = sum(file.deletions, deletions);
		file.insertions = sum(file.insertions, insertions);
	}
	return files.flatMap(({ after, before, deletions, insertions }): GitComparedChange[] => {
		const kept = insertions === null || deletions === null ? null : insertions - deletions;
		if (after === null) {
			if (before === null) return [];
			const lines = { deletions: kept === null ? null : Math.max(0, -kept), insertions: 0 };
			return [{ ...lines, original: null, path: before, type: 'deleted' }];
		}
		if (before === null) {
			const lines = { deletions: 0, insertions: kept === null ? null : Math.max(0, kept) };
			return [{ ...lines, original: null, path: after, type: 'added' }];
		}
		return before === after
			? [{ deletions, insertions, original: null, path: after, type: 'modified' }]
			: [{ deletions, insertions, original: before, path: after, type: 'renamed' }];
	});
}

/** Tells whether a path of a repository is one a search looks at: `/` and a path, or part of one. */
function pathMatcher(
	pattern: string | undefined,
	repository: string,
): (path: string | null) => boolean {
	if (pattern === undefined) return () => true;
	const below = (path: string): string => path.slice(repository.length).replaceAll('\\', '/');
	if (pattern.startsWith('/')) {
		const place = `${pattern.replace(/\/+$/u, '')}/`;
		return (path) => path !== null && `${below(path)}/`.startsWith(place);
	}
	const pieces = pattern.toLowerCase().split('*');
	return (path) => {
		let rest = path === null ? '' : below(path).toLowerCase();
		return pieces.every((piece) => {
			const at = rest.indexOf(piece);
			rest = rest.slice(at + piece.length);
			return at >= 0;
		});
	};
}

/** The subject of a message, its first paragraph on one line, and whether there is more. */
function subjectOf(message: string): { readonly body: boolean; readonly subject: string } {
	const [subject = '', ...body] = message.trim().split(/\n\s*\n/u);
	return { body: body.length > 0, subject: subject.replaceAll(/\s*\n\s*/gu, ' ') };
}

/** One repository of the in-memory machine, whose history was written down, as a graph reads it. */
export class MemoryGitRepository {
	/** Every commit by its full name, the stashes' too. */
	private readonly commits: ReadonlyMap<string, MemoryCommit>;
	private readonly facts: MemoryGitFacts;
	private readonly history: MemoryGitHistory;

	public constructor(history: MemoryGitHistory) {
		this.facts = memoryGitFacts(history);
		this.history = history;
		this.commits = new Map(
			[...this.facts.stashed, ...this.facts.commits].map((commit) => [commit.commit, commit]),
		);
	}

	public graph({ commits, previous, revisions }: Request<'graph'>): Answer<'graph'> {
		const tips = revisions?.map((revision) => this.revision(revision)) ?? this.tips();
		if (tips.includes(null)) return failure('git-failed');
		const listed = this.walk(tips);
		const more = this.history.more === true || listed.length > commits;
		const graph = memoryWalkGraph(this.facts, listed.slice(0, commits), more);
		return ok(graph.state === previous?.state ? { kind: 'unchanged' } : graph);
	}

	public summaries({ commits, statistics }: Request<'commits'>): Answer<'commits'> {
		return ok(
			commits.flatMap((name) => {
				const commit = this.commits.get(name);
				if (commit === undefined) return [];
				const { authorEmail, authorName, authorTimeMs, commitTimeMs, message } = commit;
				return [
					{
						...subjectOf(message),
						authorEmail,
						authorName,
						authorTimeMs,
						commit: name,
						commitTimeMs,
						statistics: statistics === true ? this.statisticsOf(commit) : null,
					},
				];
			}),
		);
	}

	public details(name: string): FileResult<GitCommitDetails> {
		const commit = this.commits.get(name);
		if (commit === undefined) return failure('not-found');
		const { changes: _changes, ...details } = commit;
		return ok({ ...details, statistics: this.statisticsOf(commit) });
	}

	public tag(name: string): Answer<'tagDetails'> {
		const ref = this.facts.graph.refs.find((candidate) => candidate.name === name);
		if (ref === undefined || !name.startsWith('refs/tags/')) return failure('not-found');
		const { commit, object } = ref;
		const tagger = object === null ? undefined : this.commits.get(commit);
		return ok({
			commit,
			message: this.history.refs?.find((candidate) => candidate.name === name)?.message ?? null,
			messageTruncated: false,
			object: object ?? commit,
			taggerEmail: tagger?.committerEmail ?? null,
			taggerName: tagger?.committerName ?? null,
			timeMs: tagger?.commitTimeMs ?? null,
		});
	}

	public compare({ from, to }: Request<'compare'>): Answer<'compare'> {
		const later = to ?? this.facts.graph.head.commit;
		if ([from, later].some((name) => name !== null && !this.commits.has(name))) {
			return failure('not-found');
		}
		if (to === null) {
			const uncommitted = this.history.uncommitted ?? [];
			return ok(together([...this.between(from, later), ...uncommitted], from === null));
		}
		const commit = this.commits.get(to);
		if (commit !== undefined && (commit.parents[0] ?? null) === from)
			return ok(this.changesOf(commit));
		return ok(together(this.between(from, to), from === null));
	}

	public find(request: Request<'findCommits'>): Answer<'findCommits'> {
		const { author, cursor, limit, path, repository, sinceMs, text, untilMs } = request;
		if ([author, path, sinceMs, text, untilMs].every((criterion) => criterion === undefined)) {
			return failure('invalid-request');
		}
		const isWanted = pathMatcher(path, repository);
		const inAuthor = this.matcher(author, request);
		const inMessage = this.matcher(text, request);
		if (inAuthor === null || inMessage === null) return failure('invalid-regex');
		const found = this.walk(this.tips()).filter(
			(commit) =>
				inAuthor(`${commit.authorName} <${commit.authorEmail}>`) &&
				inMessage(commit.message) &&
				commit.commitTimeMs >= (sinceMs ?? -Infinity) &&
				commit.commitTimeMs <= (untilMs ?? Infinity) &&
				(path === undefined ||
					this.changesOf(commit).some(
						(change) => isWanted(change.path) || isWanted(change.original),
					)),
		);
		const start = cursor === undefined ? 0 : Number(cursor);
		const end = start + limit;
		return ok({
			commits: found.slice(start, end).map(({ commit }) => commit),
			cursor: end < found.length ? String(end) : null,
		});
	}

	public mergePreview(): GitMergePreview {
		return this.history.mergePreview ?? { count: 0, paths: [], state: 'clean' };
	}

	public reflog({ limit, reference }: Request<'reflog'>): Answer<'reflog'> {
		const entries = this.history.reflogs?.[reference] ?? [];
		return ok(
			entries
				.slice(0, limit)
				.map((entry) => ({ ...entry, commit: memoryCommitName(entry.commit) })),
		);
	}

	public worktrees({ changes, repository }: Request<'worktrees'>): Answer<'worktrees'> {
		const { head } = this.facts.graph;
		const own = { bare: false, changes: null, locked: false, path: repository, prunable: false };
		return ok(
			(this.history.worktrees ?? [{ ...head, ...own }]).map((worktree) => ({
				...worktree,
				changes: changes === true ? worktree.changes : null,
				commit: worktree.commit === null ? null : memoryCommitName(worktree.commit),
			})),
		);
	}

	private matcher(
		pattern: string | undefined,
		{ caseSensitive, regex }: Request<'findCommits'>,
	): ((text: string) => boolean) | null {
		if (pattern === undefined) return () => true;
		if (regex === true) {
			try {
				const expression = new RegExp(pattern, caseSensitive === true ? 'mu' : 'imu');
				return (text) => expression.test(text);
			} catch {
				return null;
			}
		}
		if (caseSensitive === true) return (text) => text.includes(pattern);
		return (text) => text.toLowerCase().includes(pattern.toLowerCase());
	}

	/** What a walk of everything starts from. */
	private tips(): string[] {
		const { head, refs, stashes } = this.facts.graph;
		const tips = [...refs.map(({ commit }) => commit), ...stashes.map(({ base }) => base)];
		return head.commit === null ? tips : [head.commit, ...tips];
	}

	private revision(revision: string): string | null {
		const { head, refs } = this.facts.graph;
		if (revision === 'HEAD') return head.commit;
		const name = refs.find((ref) => ref.name === revision)?.commit ?? memoryCommitName(revision);
		return this.commits.has(name) ? name : null;
	}

	/** Lists the commits some names reach as Git does by itself: of those it knows of, the newest. */
	private walk(names: readonly (string | null)[]): MemoryCommit[] {
		const known = new Set<MemoryCommit>();
		const waiting: MemoryCommit[] = [];
		const learn = (name: string | null): void => {
			const commit = this.commits.get(name ?? '');
			if (commit === undefined || known.has(commit)) return;
			known.add(commit);
			waiting.push(commit);
		};
		names.forEach(learn);
		const listed: MemoryCommit[] = [];
		while (waiting.length > 0) {
			waiting.sort((one, other) => one.commitTimeMs - other.commitTimeMs);
			const newest = waiting.pop();
			if (newest === undefined) break;
			listed.push(newest);
			newest.parents.forEach(learn);
		}
		return listed;
	}

	/** Each change that leads from one commit's files to another's, in the order they are made. */
	private between(from: string | null, to: string | null): GitComparedChange[] {
		const before = this.walk([from]);
		const after = this.walk([to]);
		// A merge changes nothing itself: the commits it joins are all here.
		const only = (some: readonly MemoryCommit[], others: ReadonlySet<MemoryCommit>) =>
			some.filter((commit) => commit.parents.length < 2 && !others.has(commit));
		return [
			...only(before, new Set(after)).flatMap(({ changes }) => (changes ?? []).map(undone)),
			...only(after, new Set(before))
				.reverse()
				.flatMap(({ changes }) => changes ?? []),
		];
	}

	/** What a commit changed in its first parent. */
	private changesOf({ changes, commit, parents }: MemoryCommit): readonly GitComparedChange[] {
		return changes ?? together(this.between(parents[0] ?? null, commit), parents.length === 0);
	}

	private statisticsOf(commit: MemoryCommit): GitStatistics {
		const changes = this.changesOf(commit);
		return {
			deletions: changes.reduce((total, { deletions }) => total + (deletions ?? 0), 0),
			files: changes.length,
			insertions: changes.reduce((total, { insertions }) => total + (insertions ?? 0), 0),
		};
	}
}
