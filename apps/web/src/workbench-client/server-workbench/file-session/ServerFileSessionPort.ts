import type {
	FileCapability,
	FileSessionPort,
	FileSessionScope,
	FileWorkspaceSession,
} from '../../../file-session';
import { ServerFileChannel } from './ServerFileChannel';
import { ServerFileSession } from './ServerFileSession';
import type { ServerFileConnection } from './server-file-exchange';

export interface ServerFileSessionOptions {
	/** The capabilities the Session's handshake negotiated; the File Bar's are kept. */
	readonly capabilities: readonly string[];
	readonly connection: ServerFileConnection;
	/** The machine that holds the Session's Workspaces, as the window names it. */
	readonly machine: string;
	/** A saved machine's Server, reached through the hub, which moves less data at once. */
	readonly remote: boolean;
	/** This computer's Session, by name; null while its start did not name it. */
	readonly session: string | null;
}

const FILE_CAPABILITIES: readonly FileCapability[] = [
	'files',
	'files-edit',
	'files-history',
	'files-search',
];

/**
 * File sessions over one Server connection, for a runtime that shows that connection's Session.
 * Its sessions share the connection's room, loads and transfer IDs with any other runtime on the
 * same connection; disposing it closes the sessions it opened.
 */
export class ServerFileSessionPort implements FileSessionPort {
	readonly scope: FileSessionScope | null;
	readonly #capabilities: ReadonlySet<FileCapability>;
	readonly #channel: ServerFileChannel;
	readonly #machine: string;
	readonly #remote: boolean;
	readonly #sessions = new Set<ServerFileSession>();

	constructor(options: ServerFileSessionOptions) {
		this.#capabilities = new Set(
			FILE_CAPABILITIES.filter((capability) => options.capabilities.includes(capability)),
		);
		this.#channel = ServerFileChannel.of(options.connection, options.remote);
		this.#machine = options.machine;
		this.#remote = options.remote;
		this.scope =
			options.session === null
				? null
				: { machine: options.machine, session: options.session.toLowerCase() };
	}

	open(workspaceId: string): FileWorkspaceSession {
		const session: ServerFileSession = new ServerFileSession({
			capabilities: this.#capabilities,
			channel: this.#channel,
			machine: this.#machine,
			onClosed: () => this.#sessions.delete(session),
			remote: this.#remote,
			workspaceId,
		});
		this.#sessions.add(session);
		return session;
	}

	dispose(): void {
		for (const session of this.#sessions) session.close();
	}
}
