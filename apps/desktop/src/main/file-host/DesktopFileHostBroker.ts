import { isAbsolute } from 'node:path';

import { DesktopFileHostRendererMessageSchema } from '@orchbee/desktop-client-protocol';
import type { MessageEvent, MessagePortMain } from 'electron';

/** What Main does on this computer for the File Bar of one document. */
export interface DesktopFileHostRuntime {
	/** Shows a file or folder selected in a window of the system's file manager. */
	readonly reveal: (path: string) => void;
}

/**
 * Main's end of one document's file-host port, which carries out what the File Bar asks of this
 * computer's file manager. Only a faulty page sends a message that does not parse or a path that is
 * not absolute, so either ends the port.
 */
export class DesktopFileHostBroker {
	#disposed = false;
	readonly #port: MessagePortMain;
	readonly #runtime: DesktopFileHostRuntime;
	#started = false;

	constructor(port: MessagePortMain, runtime: DesktopFileHostRuntime) {
		this.#port = port;
		this.#runtime = runtime;
	}

	start(): void {
		if (this.#started || this.#disposed) return;
		this.#started = true;
		this.#port.on('message', this.#handleMessage);
		this.#port.on('close', this.#handleClose);
		this.#port.start();
	}

	dispose(): void {
		this.#retire(true);
	}

	readonly #handleClose = (): void => this.#retire(false);

	readonly #handleMessage = (event: MessageEvent): void => {
		if (this.#disposed) return;
		const parsed = DesktopFileHostRendererMessageSchema.safeParse(event.data);
		if (event.ports.length !== 0 || !parsed.success || !isAbsolute(parsed.data.path)) {
			this.#retire(true);
			return;
		}
		this.#runtime.reveal(parsed.data.path);
	};

	#retire(closePort: boolean): void {
		if (this.#disposed) return;
		this.#disposed = true;
		this.#port.off('message', this.#handleMessage);
		this.#port.off('close', this.#handleClose);
		if (closePort) this.#port.close();
	}
}
