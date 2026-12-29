import type { FileError, GitCommitChange, GitPort, GitRepositorySummary } from '../../file-session';
import { readGitChanges } from './readGitChanges';
import type { ScmWorkspace } from './ScmWorkspace';

/** What the upstream did to a path since the branch left it. */
export type ScmIncomingStatus = GitCommitChange['type'];

/** The paths the upstream changed, as Git spells them, a renamed one by its path before. */
export type ScmIncomingPaths = ReadonlyMap<string, ScmIncomingStatus>;

/** Where a branch is, and where its upstream is, which has commits it lacks. */
interface IncomingRange {
	readonly from: string;
	readonly to: string;
}

interface RepositoryIncoming {
	paths: ScmIncomingPaths;
	/** What `paths` changed between; null before any is read. */
	held: IncomingRange | null;
	/** What the paths to mark changed between. */
	wanted: IncomingRange;
}

/** The most files one repository marks, which a branch left far behind its upstream reaches. */
const MARKED_FILES_LIMIT = 5000;

const NO_PATHS: ScmIncomingPaths = new Map();

function incomingRange({ head, upstream, warm }: GitRepositorySummary): IncomingRange | null {
	if (!warm || head.commit === null || upstream === null) return null;
	if (upstream.behind === 0 || upstream.commit === null) return null;
	return { from: head.commit, to: upstream.commit };
}

function sameRange(one: IncomingRange | null, other: IncomingRange | null): boolean {
	return one?.from === other?.from && one?.to === other?.to;
}

/** Whether a read failed for the link's sake, which the next summary tries again. */
function linkFailed({ code }: FileError): boolean {
	return code === 'remote-disconnected' || code === 'unavailable';
}

/**
 * The paths each displayed repository's upstream changed since its branch left it, as VS Code's Git
 * extension marks them once a fetch brought them. They are read while anyone follows them, one
 * repository after another, and only when the branch or its upstream moves.
 */
export class ScmIncomingChanges {
	readonly #git: GitPort;
	readonly #listeners = new Set<() => void>();
	readonly #repositories = new Map<string, RepositoryIncoming>();
	readonly #workspace: ScmWorkspace;
	#paths: ScmIncomingPaths = NO_PATHS;
	/** The read on its way. */
	#reading: {
		readonly abort: AbortController;
		readonly range: IncomingRange;
		readonly repository: string;
	} | null = null;
	#unobserve: (() => void) | null = null;

	constructor(git: GitPort, workspace: ScmWorkspace) {
		this.#git = git;
		this.#workspace = workspace;
	}

	/** Every repository's paths. */
	get paths(): ScmIncomingPaths {
		return this.#paths;
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		if (this.#unobserve === null) {
			this.#unobserve = this.#workspace.observe(() => this.#follow(), { status: false });
			this.#follow();
		}
		return () => {
			this.#listeners.delete(listener);
			if (this.#listeners.size > 0) return;
			this.#unobserve?.();
			this.#unobserve = null;
			this.#reading?.abort.abort();
			this.#reading = null;
		};
	};

	#follow(): void {
		// Without a summary, as once the workspace forgot another place's, nothing is marked.
		const summaries = this.#workspace.state.summary?.repositories ?? [];
		const ranges = new Map(
			summaries.map((each) => [each.repository, incomingRange(each)] as const),
		);
		let changed = false;
		for (const [repository, { paths }] of this.#repositories) {
			if ((ranges.get(repository) ?? null) !== null) continue;
			changed ||= paths.size > 0;
			this.#repositories.delete(repository);
		}
		for (const [repository, wanted] of ranges) {
			if (wanted === null) continue;
			const incoming = this.#repositories.get(repository);
			if (incoming !== undefined) incoming.wanted = wanted;
			else this.#repositories.set(repository, { held: null, paths: NO_PATHS, wanted });
		}
		const reading = this.#reading;
		if (reading !== null) {
			const wanted = this.#repositories.get(reading.repository)?.wanted ?? null;
			if (!sameRange(wanted, reading.range)) {
				reading.abort.abort();
				this.#reading = null;
			}
		}
		if (changed) this.#publish();
		this.#readNext();
	}

	#readNext(): void {
		if (this.#reading !== null || this.#unobserve === null) return;
		for (const [repository, incoming] of this.#repositories) {
			if (sameRange(incoming.wanted, incoming.held)) continue;
			void this.#read(repository, incoming);
			return;
		}
	}

	async #read(repository: string, incoming: RepositoryIncoming): Promise<void> {
		const range = incoming.wanted;
		const reading = { abort: new AbortController(), range, repository };
		this.#reading = reading;
		const result = await readGitChanges(
			this.#git,
			{ ...range, repository },
			reading.abort.signal,
			MARKED_FILES_LIMIT,
		);
		if (this.#reading !== reading) return;
		this.#reading = null;
		// The summary after the link returns reads it again.
		if (result.kind === 'error' && linkFailed(result.error)) return;
		// Where Git cannot say, VS Code marks nothing.
		const changes = result.kind === 'ok' ? result.value : [];
		incoming.held = range;
		incoming.paths = new Map(changes.map(({ original, path, type }) => [original ?? path, type]));
		this.#publish();
		this.#readNext();
	}

	#publish(): void {
		this.#paths = new Map([...this.#repositories.values()].flatMap(({ paths }) => [...paths]));
		for (const listener of this.#listeners) listener();
	}
}
