import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { LiveStoredFile } from '../../agent-conversation-live';
import type { WorkbenchAuthority } from '../../workbench';
import { type ServerConnection, storeServerTerminalFile } from '../server-connection';
import { findServerTerminalBinding } from './server-terminal-binding';
import type { ServerWorkbenchSession } from './ServerWorkbenchSession';

const UNAVAILABLE: LiveStoredFile = { kind: 'failed', reason: 'unavailable' };

/**
 * Stores the files a person adds to a conversation's message on the machine of the Agent's terminal,
 * which the window need not show. The files of all conversations go one after another, so that they
 * hold no more than one viewer's lane between them.
 */
export class ServerTerminalFiles {
	readonly #connection: ServerConnection;
	readonly #session: Pick<ServerWorkbenchSession, 'snapshot'>;
	#disposed = false;
	#tail: Promise<unknown> = Promise.resolve();

	constructor(connection: ServerConnection, session: Pick<ServerWorkbenchSession, 'snapshot'>) {
		this.#connection = connection;
		this.#session = session;
	}

	readonly store: NonNullable<WorkbenchAuthority['storeTerminalFile']> = (
		presentationId,
		file,
		progress,
	) => {
		const stored = this.#tail
			.then(() => this.#store(presentationId, file, progress))
			.catch(() => UNAVAILABLE);
		this.#tail = stored;
		return stored;
	};

	dispose(): void {
		this.#disposed = true;
	}

	async #store(
		presentationId: TerminalPresentationId,
		file: File,
		progress: (share: number) => void,
	): Promise<LiveStoredFile> {
		const binding = findServerTerminalBinding(this.#session.snapshot, presentationId);
		if (this.#disposed || binding === null) return UNAVAILABLE;
		return storeServerTerminalFile(
			this.#connection,
			binding,
			file,
			() => !this.#disposed,
			progress,
		);
	}
}
