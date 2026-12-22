import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { LiveStoredFile } from '../../agent-conversation-live';
import type { WorkbenchAuthority } from '../../workbench';
import { type ServerConnection, storeServerTerminalFile } from '../server-connection';
import { findServerPresentation } from './server-presentation-lookup';
import type { ServerWorkbenchSession } from './ServerWorkbenchSession';

const UNAVAILABLE: LiveStoredFile = { kind: 'failed', reason: 'unavailable' };

/**
 * Stores the files a person adds to a conversation's message on the machine of the Agent's terminal,
 * which the window need not show, or the one its draft starts on. The files of all conversations go one after another, so that they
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
		const { snapshot } = this.#session;
		const presentation = findServerPresentation(snapshot, presentationId);
		if (this.#disposed || presentation === null) return UNAVAILABLE;
		const { agentDraft, binding } = presentation;
		if (binding === null && agentDraft === undefined) return UNAVAILABLE;
		return storeServerTerminalFile(
			this.#connection,
			binding === null
				? { kind: 'draft', presentationId }
				: { binding: { sessionId: snapshot.sessionId, ...binding }, kind: 'terminal' },
			file,
			() => !this.#disposed,
			progress,
		);
	}
}
