import {
	DesktopFileHostMainMessageSchema,
	DesktopFileHostRendererMessageSchema,
	type DesktopFileHostRendererMessage,
} from '@orchbee/desktop-client-protocol';

import type { DesktopFileHostPort, DesktopQuitGuard } from '../../file-session';
import type { DesktopSystem } from '../session-unavailable';

/**
 * The page's end of the file-host port, where the File Bar asks Desktop for what only it does: a
 * Workbench of this computer's Session reaches this computer's file manager through it, and one of
 * another machine's Session does not. Either answers Desktop's question about a quit through it.
 */
export class DesktopFileHostClient {
	#ask: (() => Promise<boolean>) | null = null;
	#disposed = false;
	#lastSaveAsId = 0;
	readonly #local: DesktopFileHostPort;
	readonly #port: MessagePort;
	readonly #remote: DesktopFileHostPort;
	/** The Save As dialogs asked for and not yet answered, by number. */
	readonly #savingAs = new Map<number, (path: string | null) => void>();
	#unsaved = false;

	constructor(port: MessagePort, system: DesktopSystem) {
		this.#port = port;
		const quit: DesktopQuitGuard = {
			answer: (ask) => {
				this.#ask = ask;
				return () => {
					if (this.#ask === ask) this.#ask = null;
				};
			},
			setUnsaved: (unsaved) => {
				if (unsaved === this.#unsaved) return;
				this.#unsaved = unsaved;
				this.#post({ type: 'desktop-file-host-unsaved-changed', unsaved });
			},
		};
		this.#local = {
			local: {
				reveal: (path) => this.#post({ path, type: 'desktop-file-host-reveal-requested' }),
				saveAs: (defaultPath) => this.#saveAs(defaultPath),
				system,
			},
			quit,
		};
		this.#remote = { local: null, quit };
		port.addEventListener('message', ({ data }) => this.#receive(data));
		port.start();
	}

	/** What a Workbench of this computer's Session, or of another machine's, may ask for. */
	portFor(local: boolean): DesktopFileHostPort {
		return local ? this.#local : this.#remote;
	}

	dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		this.#port.close();
		for (const answer of this.#savingAs.values()) answer(null);
		this.#savingAs.clear();
	}

	#saveAs(defaultPath: string): Promise<string | null> {
		if (this.#disposed) return Promise.resolve(null);
		this.#lastSaveAsId += 1;
		const saveAsId = this.#lastSaveAsId;
		return new Promise((resolve) => {
			// A path Main would refuse is sent nowhere, so no dialog shows.
			if (this.#post({ defaultPath, saveAsId, type: 'desktop-file-host-save-as-requested' })) {
				this.#savingAs.set(saveAsId, resolve);
			} else {
				resolve(null);
			}
		});
	}

	/** Sends a message Main accepts; a path Main would refuse names no file of this computer. */
	#post(message: DesktopFileHostRendererMessage): boolean {
		const parsed = DesktopFileHostRendererMessageSchema.safeParse(message);
		if (this.#disposed || !parsed.success) return false;
		this.#port.postMessage(parsed.data);
		return true;
	}

	#receive(data: unknown): void {
		const parsed = DesktopFileHostMainMessageSchema.safeParse(data);
		if (!parsed.success) return;
		const message = parsed.data;
		if (message.type === 'desktop-file-host-save-as-answered') {
			const answer = this.#savingAs.get(message.saveAsId);
			this.#savingAs.delete(message.saveAsId);
			answer?.(message.path);
			return;
		}
		const { quitId } = message;
		const ask = this.#ask;
		// Without a File Bar to ask, nothing here holds the quit; a question that fails keeps the edits.
		const answer = ask === null ? Promise.resolve(true) : ask().catch(() => false);
		void answer.then((proceed) =>
			this.#post({ proceed, quitId, type: 'desktop-file-host-quit-answered' }),
		);
	}
}
