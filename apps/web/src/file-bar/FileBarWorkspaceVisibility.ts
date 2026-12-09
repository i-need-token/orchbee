import type { FileRecordStorage } from '../file-session';
import {
	forgetFileBarVisibility,
	readFileBarVisibility,
	writeFileBarVisibility,
} from './file-bar-visibility-storage';

/**
 * Whether the File Bar shows docked in each Workspace, which each keeps as its own: shown in one and
 * hidden in another, each stays so as the person switches between them, and in the next run.
 *
 * A Workspace with no state of its own, new or from before Workspaces had one, shows the File Bar as
 * it was last left in any Workspace. Once the window has shown it, it keeps what it showed: as the
 * person shows or hides the File Bar elsewhere, each Workspace shown that way takes the state it
 * showed as its own, so only the Workspace the person is in changes. One not shown since this run
 * started still takes the state as it is last left when it first shows. What the device kept is
 * read as the window starts; each change is kept as it is made.
 */
export class FileBarWorkspaceVisibility {
	readonly #listeners = new Set<() => void>();
	/** The Workspaces the window has shown in this run while they had no state of their own. */
	readonly #shownWithoutOwn = new Set<string>();
	readonly #storage: FileRecordStorage | undefined;
	#workspaces: ReadonlyMap<string, boolean>;

	constructor(storage: FileRecordStorage | undefined) {
		this.#storage = storage;
		this.#workspaces = readFileBarVisibility(storage);
	}

	/** Each Workspace's state of its own, by its ID; a new map at every change. */
	readonly getSnapshot = (): ReadonlyMap<string, boolean> => this.#workspaces;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Whether the File Bar shows in a Workspace, or outside any, where it was last left as `lastLeft`. */
	visibleIn(workspaceId: string | null, lastLeft: boolean): boolean {
		return (workspaceId === null ? undefined : this.#workspaces.get(workspaceId)) ?? lastLeft;
	}

	/** Notes a Workspace the window shows, which keeps what it shows as the File Bar changes elsewhere. */
	shown(workspaceId: string): void {
		if (!this.#workspaces.has(workspaceId)) this.#shownWithoutOwn.add(workspaceId);
	}

	/**
	 * The person showed or hid the File Bar in a Workspace, or outside any, where it was last left as
	 * `lastLeft`. Returns how it is last left now, which the caller keeps: unchanged unless the
	 * Workspace's state changed.
	 */
	set(workspaceId: string | null, visible: boolean, lastLeft: boolean): boolean {
		if (this.visibleIn(workspaceId, lastLeft) === visible) return lastLeft;
		const kept = new Map<string, boolean>();
		if (workspaceId !== null) {
			kept.set(workspaceId, visible);
			this.#shownWithoutOwn.delete(workspaceId);
		}
		// How the File Bar was last left changes, so what the others showed becomes theirs first.
		if (visible !== lastLeft) {
			for (const shown of this.#shownWithoutOwn) kept.set(shown, lastLeft);
			this.#shownWithoutOwn.clear();
		}
		if (kept.size > 0) {
			this.#workspaces = new Map([...this.#workspaces, ...kept]);
			writeFileBarVisibility(this.#storage, kept);
			this.#publish();
		}
		return visible;
	}

	/** Forgets Workspaces that are gone, here and on this device. */
	forget(workspaceIds: readonly string[]): void {
		if (workspaceIds.length === 0) return;
		for (const workspaceId of workspaceIds) this.#shownWithoutOwn.delete(workspaceId);
		forgetFileBarVisibility(this.#storage, workspaceIds);
		if (!workspaceIds.some((workspaceId) => this.#workspaces.has(workspaceId))) return;
		const gone = new Set(workspaceIds);
		this.#workspaces = new Map(
			[...this.#workspaces].filter(([workspaceId]) => !gone.has(workspaceId)),
		);
		this.#publish();
	}

	#publish(): void {
		for (const listener of this.#listeners) listener();
	}
}
