import type { FileSessionRegistry, FileWorkspaceSession } from '../../file-session';
import type { SourceControlGitSessions } from '../../source-control';

/** What follows the sessions, with what ends its following of each. */
interface Follower {
	readonly enter: (session: FileWorkspaceSession) => () => void;
	readonly leaves: Map<FileWorkspaceSession, () => void>;
}

/**
 * The sessions whose Git asks this window: the one it shows, and each one an operation keeps, so an
 * operation outlasts a switch to another Workspace and its questions still reach the window that
 * started it. A session's prompts go to another window that follows them once it leaves.
 */
export class WorkbenchGitSessions implements SourceControlGitSessions {
	/** How many keep each session: the window while it shows its Workspace, and each operation. */
	readonly #counts = new Map<FileWorkspaceSession, number>();
	readonly #followers = new Set<Follower>();
	readonly #registry: FileSessionRegistry | null;

	constructor(registry: FileSessionRegistry | null) {
		this.#registry = registry;
	}

	each(enter: (session: FileWorkspaceSession) => () => void): () => void {
		const follower: Follower = { enter, leaves: new Map() };
		this.#followers.add(follower);
		for (const session of this.#counts.keys()) follower.leaves.set(session, enter(session));
		return () => {
			if (!this.#followers.delete(follower)) return;
			for (const leave of follower.leaves.values()) leave();
		};
	}

	keep(session: FileWorkspaceSession): () => void {
		const hold = this.#registry?.hold(session.workspaceId, session.terminal);
		const leave = this.show(session);
		return () => {
			leave();
			hold?.release();
		};
	}

	/** Counts the session among these, without keeping it open, until the returned call. */
	show(session: FileWorkspaceSession): () => void {
		const count = this.#counts.get(session) ?? 0;
		this.#counts.set(session, count + 1);
		if (count === 0) {
			for (const { enter, leaves } of this.#followers) leaves.set(session, enter(session));
		}
		let left = false;
		return () => {
			if (left) return;
			left = true;
			this.#leave(session);
		};
	}

	#leave(session: FileWorkspaceSession): void {
		const count = (this.#counts.get(session) ?? 1) - 1;
		if (count > 0) {
			this.#counts.set(session, count);
			return;
		}
		this.#counts.delete(session);
		for (const { leaves } of this.#followers) {
			const leave = leaves.get(session);
			leaves.delete(session);
			leave?.();
		}
	}
}
