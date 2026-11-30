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
	readonly #local: DesktopFileHostPort;
	readonly #port: MessagePort;
	readonly #remote: DesktopFileHostPort;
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
	}

	#post(message: DesktopFileHostRendererMessage): void {
		// A path Main would refuse names no file of this computer, so nothing shows it.
		const parsed = DesktopFileHostRendererMessageSchema.safeParse(message);
		if (!this.#disposed && parsed.success) this.#port.postMessage(parsed.data);
	}

	#receive(data: unknown): void {
		const message = DesktopFileHostMainMessageSchema.safeParse(data);
		if (!message.success) return;
		const { quitId } = message.data;
		const ask = this.#ask;
		// Without a File Bar to ask, nothing here holds the quit; a question that fails keeps the edits.
		const answer = ask === null ? Promise.resolve(true) : ask().catch(() => false);
		void answer.then((proceed) =>
			this.#post({ proceed, quitId, type: 'desktop-file-host-quit-answered' }),
		);
	}
}
