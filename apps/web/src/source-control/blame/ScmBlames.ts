import type { GitPort } from '../../file-session';
import { readGitBlame, type GitBlame } from '../model/readGitBlame';

/** A file as one commit holds it. */
interface ScmBlamedFile {
	readonly commit: string;
	readonly path: string;
	readonly repository: string;
}

/** How many blames are kept, as VS Code's Git keeps a repository's. */
const MAXIMUM_KEPT = 100;

/**
 * Where the lines of files come from, as commits hold the files. Each is read once and kept, as a
 * commit never changes; the one asked for longest ago goes first.
 */
export class ScmBlames {
	readonly #git: GitPort;
	readonly #kept = new Map<string, Promise<GitBlame | null>>();

	constructor(git: GitPort) {
		this.#git = git;
	}

	/** A file's blame; null where Git has none, or where it cannot be read now. */
	read(file: ScmBlamedFile): Promise<GitBlame | null> {
		const key = JSON.stringify([file.repository, file.commit, file.path]);
		const blame = this.#kept.get(key) ?? this.#load(key, file);
		this.#kept.delete(key);
		this.#kept.set(key, blame);
		for (const oldest of this.#kept.keys()) {
			if (this.#kept.size <= MAXIMUM_KEPT) break;
			this.#kept.delete(oldest);
		}
		return blame;
	}

	async #load(key: string, file: ScmBlamedFile): Promise<GitBlame | null> {
		// The editors that ask for it share it, so it ends only with the session.
		const result = await readGitBlame(this.#git, file, new AbortController().signal);
		if (result.kind === 'ok') return result.value;
		// What Git refuses once, such as a path the commit does not hold, it always refuses.
		if (result.error.code !== 'git-failed') this.#kept.delete(key);
		return null;
	}
}
