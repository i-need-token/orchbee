import type { FileCapability, FileSessionPort, FileWorkspaceSession } from '../../../file-session';
import { ServerFileChannel } from './ServerFileChannel';
import { ServerFileSession } from './ServerFileSession';
import type { ServerFileConnection } from './server-file-exchange';

/** How often the window saw each machine connect again, as the machines it saves report it. */
export interface ServerMachineReturns {
	/** The times `machine` came back online since the window started. */
	returnsOf(machine: string): number;
	subscribe(listener: () => void): () => void;
}

/** Where the Session's Workspaces keep their files, which each Workspace's session follows. */
export interface ServerFilePlaces extends ServerMachineReturns {
	/**
	 * The folder a Workspace's files stand in: its first terminal's on its machine, or its primary
	 * Directory; null for one without a Directory and for what is no Workspace, such as a terminal.
	 */
	folderOf(id: string): string | null;
	/**
	 * The machine that holds a Workspace's primary Directory, `local` for this computer and for a
	 * Workspace without one, or the machine that runs a terminal, given by its Presentation; null for
	 * a Workspace or terminal the Session does not have.
	 */
	machineOf(id: string): string | null;
}

export interface ServerFileSessionOptions {
	/** The capabilities the Session's handshake negotiated; the File Bar's are kept. */
	readonly capabilities: readonly string[];
	readonly connection: ServerFileConnection;
	/** Where each Workspace's files are now. */
	readonly places: ServerFilePlaces;
	/** A saved machine's Server, reached through the hub, which moves less data at once. */
	readonly remote: boolean;
	/** This computer's Session, by name; null while its start did not name it. */
	readonly session: string | null;
}

const FILE_CAPABILITIES: readonly FileCapability[] = [
	'files',
	'files-edit',
	'files-graph',
	'files-history',
	'files-line-counts',
	'files-search',
	'files-terminal',
];

/** How the Server names this computer among the machines that hold a Workspace's files. */
const THIS_COMPUTER = 'local';

/**
 * File sessions over one Server connection, for a runtime that shows that connection's Session.
 * Its sessions share the connection's room, loads and transfer IDs with any other runtime on the
 * same connection; disposing it closes the sessions it opened. Each session follows its Workspace's
 * files to the machine that holds them, and opens what it lost again once that machine connects
 * again.
 */
export class ServerFileSessionPort implements FileSessionPort {
	readonly capabilities: ReadonlySet<FileCapability>;
	readonly session: string | null;
	readonly #channel: ServerFileChannel;
	readonly #places: ServerFilePlaces;
	/** Each open session, with how often its machine had come back when it last opened there. */
	readonly #sessions = new Map<ServerFileSession, number>();
	#unfollow: (() => void) | null = null;

	constructor(options: ServerFileSessionOptions) {
		this.capabilities = new Set(
			FILE_CAPABILITIES.filter((capability) => options.capabilities.includes(capability)),
		);
		this.#channel = ServerFileChannel.of(options.connection, options.remote);
		this.#places = options.places;
		this.session = options.session === null ? null : options.session.toLowerCase();
	}

	/**
	 * Where a Workspace's files are, or a terminal's: on the machine the Session places it, or, for
	 * one the Session no longer has, where its open session last found them.
	 */
	machineOf(id: string): string {
		const placed = this.#places.machineOf(id);
		if (placed !== null) return placed;
		for (const session of this.#sessions.keys()) {
			if ((session.terminal ?? session.workspaceId) === id) return session.machine;
		}
		return THIS_COMPUTER;
	}

	folderOf(id: string): string | null {
		return this.#places.folderOf(id);
	}

	has(id: string): boolean {
		return this.#places.machineOf(id) !== null;
	}

	subscribe(listener: () => void): () => void {
		return this.#places.subscribe(listener);
	}

	open(workspaceId: string, terminal: string | null): FileWorkspaceSession {
		const machine = this.machineOf(terminal ?? workspaceId);
		const session: ServerFileSession = new ServerFileSession({
			capabilities: this.capabilities,
			channel: this.#channel,
			machine,
			onClosed: () => this.#forget(session),
			placed: () => terminal === null || this.has(terminal),
			recorded: (path) => this.#recorded(session.machine, path),
			terminal,
			workspaceId,
		});
		this.#sessions.set(session, this.#places.returnsOf(machine));
		this.#unfollow ??= this.#places.subscribe(() => this.#follow());
		return session;
	}

	dispose(): void {
		for (const session of this.#sessions.keys()) session.close();
	}

	/**
	 * Moves each session whose Workspace moved, and retries those whose machine came back. A
	 * terminal's never moves, as one that moves is a new terminal.
	 */
	#follow(): void {
		for (const [session, returns] of this.#sessions) {
			const placed = this.#places.machineOf(session.terminal ?? session.workspaceId);
			if (placed !== null && placed !== session.machine) {
				this.#sessions.set(session, this.#places.returnsOf(placed));
				session.move(placed);
				continue;
			}
			const now = this.#places.returnsOf(session.machine);
			if (now === returns) continue;
			this.#sessions.set(session, now);
			session.retry();
		}
	}

	/**
	 * Tells every session on `machine`, which keeps one Local History, of a change to it: a file is
	 * saved through its tab's session while the File Bar's shows its Timeline.
	 */
	#recorded(machine: string, path: string | null): void {
		for (const session of this.#sessions.keys()) {
			if (session.machine === machine) session.history.recorded(path);
		}
	}

	#forget(session: ServerFileSession): void {
		this.#sessions.delete(session);
		if (this.#sessions.size > 0) return;
		this.#unfollow?.();
		this.#unfollow = null;
	}
}
