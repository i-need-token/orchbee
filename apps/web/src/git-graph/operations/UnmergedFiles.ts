import type {
	FileWorkspaceSession,
	GitRepositorySummary,
	GitStatusEntry,
} from '../../file-session';
import { holdsConflictMarkers } from '../../source-control';
import { readStatusEntries } from './utils/readStatusEntries';

/** How both sides changed a file that Git could not merge, as a status writes it. */
const UNMERGED: ReadonlySet<string> = new Set(['AA', 'AU', 'DD', 'DU', 'UA', 'UD', 'UU']);
/** The most of them that are looked into. */
const MOST = 100;

/** What became of the files Git could not merge. */
export interface UnmergedState {
	/** Those the person still has to decide about. */
	readonly left: readonly string[];
	/** Those without conflicts any more, which only have to be staged. */
	readonly settled: readonly string[];
}

/**
 * The files an operation in progress could not merge. Git counts one until it is staged; for a person
 * it is settled once the markers it was seen with are gone. One that never had any, such as a picture
 * or a file that one side deleted, waits for them to stage it.
 */
export class UnmergedFiles {
	readonly #marked = new Set<string>();
	readonly #repository: string;
	readonly #session: () => FileWorkspaceSession;
	#entries: readonly GitStatusEntry[] = [];
	#state: UnmergedState | null = null;

	public constructor(session: () => FileWorkspaceSession, repository: string) {
		this.#repository = repository;
		this.#session = session;
	}

	/** Null before the files were read. */
	public get state(): UnmergedState | null {
		return this.#state;
	}

	/** Looks into them, as a status lists them. */
	public async read(
		{ revision }: GitRepositorySummary,
		signal: AbortSignal,
	): Promise<UnmergedState | null> {
		const session = this.#session();
		const status = await readStatusEntries(session.git, this.#repository, revision, signal);
		if (signal.aborted) return null;
		// One that a newer status replaced leaves the files as the last one listed them.
		if (status.kind === 'ok') {
			this.#entries = status.value.filter(({ x, y }) => UNMERGED.has(`${x}${y}`));
		} else if (this.#state === null) return null;
		const entries = this.#entries;
		const settled = await Promise.all(
			entries.map(({ path }, place) => (place < MOST ? this.#isSettled(path, signal) : false)),
		);
		if (signal.aborted) return null;
		const pathsThat = (are: boolean): readonly string[] =>
			entries.filter((_entry, place) => settled[place] === are).map(({ path }) => path);
		this.#state = { left: pathsThat(false), settled: pathsThat(true) };
		return this.#state;
	}

	/** Forgets them, as the operation goes on to the next. */
	public forget(): void {
		this.#entries = [];
		this.#marked.clear();
		this.#state = null;
	}

	async #isSettled(path: string, signal: AbortSignal): Promise<boolean> {
		if (await holdsConflictMarkers(this.#session(), path, signal)) {
			this.#marked.add(path);
			return false;
		}
		return this.#marked.has(path);
	}
}
