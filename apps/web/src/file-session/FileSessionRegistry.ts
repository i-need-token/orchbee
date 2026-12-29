import type { FileCapability, FileSessionPort, FileWorkspaceSession } from './file-session-port';

/** A hold on one session, which stays open while any hold does. */
export interface FileSessionHold {
	readonly session: FileWorkspaceSession;
	/** Ends this hold; releasing it again does nothing. */
	release(): void;
}

interface HeldSession {
	holders: number;
	readonly session: FileWorkspaceSession;
}

/**
 * The Client's file sessions, one per Workspace and one per terminal a File Bar follows. The first
 * hold opens a session and the last release closes it, so files that nothing shows or remembers have
 * none.
 */
export class FileSessionRegistry {
	private readonly held = new Map<string, HeldSession>();
	private readonly port: FileSessionPort;

	public constructor(port: FileSessionPort) {
		this.port = port;
	}

	/** What each session offers. */
	public get capabilities(): ReadonlySet<FileCapability> {
		return this.port.capabilities;
	}

	/**
	 * The folder a Workspace's files stand in now, as the Session states it; null for one without a
	 * folder, and for a terminal, whose folder only the machine that runs it knows.
	 */
	public folderOf(id: string): string | null {
		return this.port.folderOf(id);
	}

	/** Whether the Session still has a Workspace, or a terminal given by its Presentation. */
	public has(id: string): boolean {
		return this.port.has(id);
	}

	/** Calls `listener` each time a Workspace or a terminal may have come, gone or changed machine. */
	public subscribe(listener: () => void): () => void {
		return this.port.subscribe(listener);
	}

	/**
	 * Holds the session of a Workspace's files, or with `terminal`, a Presentation of the Workspace,
	 * of that terminal's.
	 */
	public hold(workspaceId: string, terminal: string | null = null): FileSessionHold {
		const key = terminal ?? workspaceId;
		let entry = this.held.get(key);
		if (entry === undefined) {
			entry = { holders: 0, session: this.port.open(workspaceId, terminal) };
			this.held.set(key, entry);
		}
		entry.holders += 1;
		const held = entry;
		let released = false;
		return {
			release: () => {
				if (released) return;
				released = true;
				held.holders -= 1;
				if (held.holders > 0) return;
				this.held.delete(key);
				held.session.close();
			},
			session: held.session,
		};
	}
}
