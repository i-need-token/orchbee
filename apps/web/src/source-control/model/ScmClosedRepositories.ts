import type { FileRecordStorage } from '../../file-session';
import {
	readSourceControlClosed,
	writeSourceControlClosed,
} from './source-control-view-state-storage';

/** Workspaces whose closed repositories stay in memory, the first read going first. */
const REMEMBERED_WORKSPACES = 50;

/**
 * The repositories closed in each Workspace, which Source Control's view and its count of changes
 * leave out until Reopen Closed Repositories, as VS Code's do. A Workspace's are read from this
 * device as they are first asked for on the machine that holds its files, and kept there as they
 * change.
 */
export class ScmClosedRepositories {
	/** By the Workspace and its machine, where the same path is another repository. */
	readonly #closed = new Map<string, ReadonlySet<string>>();
	readonly #listeners = new Set<() => void>();
	readonly #storage: FileRecordStorage | undefined;

	constructor(storage: FileRecordStorage | undefined) {
		this.#storage = storage;
	}

	/** A Workspace's closed repositories in closing order. */
	of(workspaceId: string): ReadonlySet<string> {
		let closed = this.#closed.get(this.#key(workspaceId));
		if (closed === undefined) {
			closed = new Set(readSourceControlClosed(this.#storage, workspaceId));
			this.#remember(workspaceId, closed);
		}
		return closed;
	}

	/** Close Repository: Source Control leaves these repositories out, which the Workspace remembers. */
	close(workspaceId: string, repositories: readonly string[]): void {
		this.#set(workspaceId, new Set([...this.of(workspaceId), ...repositories]));
	}

	/** Reopen Closed Repositories: these show again once discovery finds them. */
	reopen(workspaceId: string, repositories: readonly string[]): void {
		const reopened = new Set(repositories);
		this.#set(
			workspaceId,
			new Set([...this.of(workspaceId)].filter((repository) => !reopened.has(repository))),
		);
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	#key(workspaceId: string): string {
		return `${workspaceId} ${this.#storage?.scopeOf(workspaceId).machine ?? ''}`;
	}

	#remember(workspaceId: string, closed: ReadonlySet<string>): void {
		this.#closed.set(this.#key(workspaceId), closed);
		for (const remembered of this.#closed.keys()) {
			if (this.#closed.size <= REMEMBERED_WORKSPACES) break;
			this.#closed.delete(remembered);
		}
	}

	#set(workspaceId: string, closed: ReadonlySet<string>): void {
		this.#remember(workspaceId, closed);
		writeSourceControlClosed(this.#storage, workspaceId, [...closed]);
		for (const listener of this.#listeners) listener();
	}
}
