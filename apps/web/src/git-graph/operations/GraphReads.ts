import type {
	FileResult,
	FileWorkspaceSession,
	GitCommitDetails,
	GitComparedChange,
	GitMergePreview,
	GitReflogEntry,
	GitRepositorySummary,
	GitStatusEntry,
} from '../../file-session';
import { CommitSummaries } from '../model/CommitSummaries';
import type { GraphDialogCommit } from './types/graph-dialog';
import { readStatusEntries } from './utils/readStatusEntries';

/** Something a dialog shows once it was read. */
export type GraphRead<Value> =
	| { readonly kind: 'failed' }
	| { readonly kind: 'read'; readonly value: Value }
	| { readonly kind: 'reading' };

/** Reads each thing once, as it is first asked for, only so many at a time. */
class KeyedReads<Value> {
	readonly #atOnce: number;
	readonly #changed: () => void;
	readonly #known = new Map<string, GraphRead<Value>>();
	readonly #signal: AbortSignal;
	readonly #waiting: (() => Promise<void>)[] = [];
	#running = 0;

	public constructor(changed: () => void, signal: AbortSignal, atOnce = Number.POSITIVE_INFINITY) {
		this.#atOnce = atOnce;
		this.#changed = changed;
		this.#signal = signal;
	}

	public of(
		key: string,
		read: (signal: AbortSignal) => Promise<FileResult<Value>>,
	): GraphRead<Value> {
		const known = this.#known.get(key);
		if (known !== undefined) return known;
		const reading: GraphRead<Value> = { kind: 'reading' };
		this.#known.set(key, reading);
		this.#waiting.push(async () => {
			const result = await read(this.#signal);
			if (this.#signal.aborted) return;
			this.#known.set(
				key,
				result.kind === 'ok' ? { kind: 'read', value: result.value } : { kind: 'failed' },
			);
			this.#changed();
		});
		this.#go();
		return reading;
	}

	#go(): void {
		if (this.#signal.aborted || this.#running >= this.#atOnce) return;
		const next = this.#waiting.shift();
		if (next === undefined) return;
		this.#running += 1;
		void next().finally(() => {
			this.#running -= 1;
			this.#go();
		});
	}
}

/** How many entries of a branch's record a dialog lists. */
const POSITIONS = 60;
/** How many comparisons run at a time, which a list of branches asks for by the dozen. */
const COMPARISONS = 4;

/** What one dialog reads of a repository while it is open; it is described again with each answer. */
export class GraphReads {
	readonly #comparisons: KeyedReads<readonly GitComparedChange[]>;
	readonly #controller = new AbortController();
	readonly #details: KeyedReads<GitCommitDetails>;
	readonly #git: () => FileWorkspaceSession['git'];
	readonly #known: CommitSummaries;
	readonly #positions: KeyedReads<readonly GitReflogEntry[]>;
	readonly #previews: KeyedReads<GitMergePreview>;
	readonly #repository: string;
	readonly #status: KeyedReads<readonly GitStatusEntry[]>;
	readonly #summaries: CommitSummaries;
	readonly #wanted = new Set<string>();

	public constructor(
		git: () => FileWorkspaceSession['git'],
		repository: string,
		known: CommitSummaries,
		changed: () => void,
	) {
		const { signal } = this.#controller;
		this.#comparisons = new KeyedReads(changed, signal, COMPARISONS);
		this.#details = new KeyedReads(changed, signal);
		this.#git = git;
		this.#known = known;
		this.#positions = new KeyedReads(changed, signal);
		this.#previews = new KeyedReads(changed, signal);
		this.#repository = repository;
		this.#status = new KeyedReads(changed, signal);
		// A subject that cannot be read shows as the commit's name, so nobody is told.
		this.#summaries = new CommitSummaries(
			(commits, reading) => git().commits({ commits, repository }, reading),
			() => undefined,
		);
		this.#summaries.subscribe(changed);
	}

	/** The files that differ between two commits. */
	public compare(from: string, to: string): GraphRead<readonly GitComparedChange[]> {
		return this.#comparisons.of(`${from}:${to}`, (signal) =>
			this.#git().compare({ from, repository: this.#repository, to }, signal),
		);
	}

	public details(commit: string): GraphRead<GitCommitDetails> {
		return this.#details.of(commit, (signal) =>
			this.#git().commitDetails({ commit, repository: this.#repository }, signal),
		);
	}

	/** Whether the repository could not say anything of a commit, as of one Git has removed. */
	public isMissing(commit: string): boolean {
		return this.#summaries.isMissing(commit);
	}

	/** Where a branch was, the latest first. */
	public positions(reference: string): GraphRead<readonly GitReflogEntry[]> {
		return this.#positions.of(reference, (signal) =>
			this.#git().reflog({ limit: POSITIONS, reference, repository: this.#repository }, signal),
		);
	}

	/** Whether a merge would conflict, or with `base` a cherry-pick or a revert. */
	public preview(request: {
		readonly base?: string | undefined;
		readonly ours: string;
		readonly theirs: string;
	}): GraphRead<GitMergePreview> {
		const { base = '', ours, theirs } = request;
		return this.#previews.of(`${base}:${ours}:${theirs}`, (signal) =>
			this.#git().previewMerge({ ...request, repository: this.#repository }, signal),
		);
	}

	/** The changed files, as the status a summary counts lists them. */
	public status({ revision }: GitRepositorySummary): GraphRead<readonly GitStatusEntry[]> {
		return this.#status.of(String(revision), (signal) =>
			readStatusEntries(this.#git(), this.#repository, revision, signal),
		);
	}

	/** The first line of a commit's message; null while it is read and where it cannot be. */
	public subject(commit: string): string | null {
		this.#want([commit]);
		return (this.#known.of(commit) ?? this.#summaries.of(commit))?.subject ?? null;
	}

	public commits(commits: readonly string[]): readonly GraphDialogCommit[] {
		this.#want(commits);
		return commits.map((commit) => ({ commit, subject: this.subject(commit) }));
	}

	public dispose(): void {
		this.#controller.abort();
		this.#summaries.dispose();
	}

	/** Reads what these commits say of themselves, unless it is known or was asked for before. */
	#want(commits: readonly string[]): void {
		const before = this.#wanted.size;
		for (const commit of commits) {
			if (this.#known.of(commit) === undefined) this.#wanted.add(commit);
		}
		if (this.#wanted.size > before) this.#summaries.want([...this.#wanted]);
	}
}
