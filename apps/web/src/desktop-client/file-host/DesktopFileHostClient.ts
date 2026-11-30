import {
	DesktopFileHostRendererMessageSchema,
	type DesktopFileHostRendererMessage,
} from '@orchbee/desktop-client-protocol';

import type { DesktopFileHostPort } from '../../file-session';
import type { DesktopSystem } from '../session-unavailable';

/**
 * The page's end of the file-host port, where the File Bar asks Desktop for what only it does: a
 * Workbench of this computer's Session reaches this computer's file manager through it, and one of
 * another machine's Session does not.
 */
export class DesktopFileHostClient {
	readonly #local: DesktopFileHostPort;
	readonly #port: MessagePort;
	readonly #remote: DesktopFileHostPort = { local: null };

	constructor(port: MessagePort, system: DesktopSystem) {
		this.#port = port;
		this.#local = {
			local: {
				reveal: (path) => this.#post({ path, type: 'desktop-file-host-reveal-requested' }),
				system,
			},
		};
	}

	/** What a Workbench of this computer's Session, or of another machine's, may ask for. */
	portFor(local: boolean): DesktopFileHostPort {
		return local ? this.#local : this.#remote;
	}

	dispose(): void {
		this.#port.close();
	}

	#post(message: DesktopFileHostRendererMessage): void {
		// A path Main would refuse names no file of this computer, so nothing shows it.
		const parsed = DesktopFileHostRendererMessageSchema.safeParse(message);
		if (parsed.success) this.#port.postMessage(parsed.data);
	}
}
