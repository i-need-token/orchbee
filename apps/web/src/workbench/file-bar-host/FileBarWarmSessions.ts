import type {
	FileSessionHold,
	FileSessionRegistry,
	FileWorkspaceSession,
} from '../../file-session';

/**
 * How many sessions of one Workspace the File Bar keeps open: the one it shows and those it showed
 * last. Each keeps a root stream and its loaded folders' watches on its machine.
 */
const WARM_SESSIONS = 4;

/**
 * The sessions the File Bar showed last in one Workspace, its own and its terminals', the shown one
 * among them, which stay open so that showing one again shows its tree at once, as a Workspace
 * switch does. Another Workspace or registry lets them all go.
 */
export class FileBarWarmSessions {
	/** By the terminal's Presentation, or the Workspace's id for its own, least recently shown first. */
	readonly #holds = new Map<string, FileSessionHold>();
	#registry: FileSessionRegistry | null = null;
	#workspaceId: string | null = null;

	/** Shows the session of a Workspace's files, or with `terminal` of that terminal's. */
	take(
		registry: FileSessionRegistry,
		workspaceId: string,
		terminal: string | null,
	): FileWorkspaceSession {
		if (registry !== this.#registry || workspaceId !== this.#workspaceId) this.clear();
		this.#registry = registry;
		this.#workspaceId = workspaceId;
		const key = terminal ?? workspaceId;
		const hold = this.#holds.get(key) ?? registry.hold(workspaceId, terminal);
		this.#holds.delete(key);
		this.#holds.set(key, hold);
		for (const [kept, left] of this.#holds) {
			if (this.#holds.size <= WARM_SESSIONS) break;
			this.#holds.delete(kept);
			left.release();
		}
		return hold.session;
	}

	/** Lets every session go. */
	clear(): void {
		for (const hold of this.#holds.values()) hold.release();
		this.#holds.clear();
		this.#registry = null;
		this.#workspaceId = null;
	}
}
