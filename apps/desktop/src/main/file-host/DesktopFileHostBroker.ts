import { isAbsolute } from 'node:path';

import {
	DesktopFileHostRendererMessageSchema,
	type DesktopFileHostMainMessage,
} from '@orchbee/desktop-client-protocol';
import type { MessageEvent, MessagePortMain } from 'electron';

/** What Main does on this computer for the File Bar of one document. */
export interface DesktopFileHostRuntime {
	/** Hears that the port ended, so the page can no longer answer a question about a quit. */
	readonly ended: () => void;
	/** Hears the page's answer to the question about a quit it was asked under `quitId`. */
	readonly quitAnswered: (quitId: number, proceed: boolean) => void;
	/** Shows a file or folder selected in a window of the system's file manager. */
	readonly reveal: (path: string) => void;
	/**
	 * Shows the system's Save As dialog over the window, starting at `defaultPath`, and answers the
	 * absolute path chosen, or null when the person cancelled it.
	 */
	readonly saveAs: (defaultPath: string) => Promise<string | null>;
}

/**
 * Main's end of one document's file-host port, which carries out what the File Bar asks of this
 * computer's file manager, shows one Save As dialog at a time, keeps whether the File Bar holds
 * unsaved edits, and carries the question about a quit. Only a faulty page sends a message that
 * does not parse or a path that is not absolute, so either ends the port.
 */
export class DesktopFileHostBroker {
	#disposed = false;
	readonly #port: MessagePortMain;
	/** A Save As dialog shows, so another request is answered at once without one. */
	#savingAs = false;
	readonly #runtime: DesktopFileHostRuntime;
	#started = false;
	#unsaved = false;

	constructor(port: MessagePortMain, runtime: DesktopFileHostRuntime) {
		this.#port = port;
		this.#runtime = runtime;
	}

	/** Whether the File Bar holds unsaved edits, as the page last said; never once the port ended. */
	get unsaved(): boolean {
		return !this.#disposed && this.#unsaved;
	}

	start(): void {
		if (this.#started || this.#disposed) return;
		this.#started = true;
		this.#port.on('message', this.#handleMessage);
		this.#port.on('close', this.#handleClose);
		this.#port.start();
	}

	/** Asks the page whether a quit may go ahead; false once the port has ended or before it starts. */
	askQuit(quitId: number): boolean {
		if (!this.#started || this.#disposed) return false;
		const message: DesktopFileHostMainMessage = {
			quitId,
			type: 'desktop-file-host-quit-requested',
		};
		this.#port.postMessage(message);
		return true;
	}

	dispose(): void {
		this.#retire(true);
	}

	readonly #handleClose = (): void => this.#retire(false);

	readonly #handleMessage = (event: MessageEvent): void => {
		if (this.#disposed) return;
		const parsed = DesktopFileHostRendererMessageSchema.safeParse(event.data);
		if (event.ports.length !== 0 || !parsed.success) {
			this.#retire(true);
			return;
		}
		const message = parsed.data;
		switch (message.type) {
			case 'desktop-file-host-reveal-requested':
				if (!isAbsolute(message.path)) {
					this.#retire(true);
					return;
				}
				this.#runtime.reveal(message.path);
				break;
			case 'desktop-file-host-unsaved-changed':
				this.#unsaved = message.unsaved;
				break;
			case 'desktop-file-host-quit-answered':
				this.#runtime.quitAnswered(message.quitId, message.proceed);
				break;
			case 'desktop-file-host-save-as-requested':
				if (!isAbsolute(message.defaultPath)) {
					this.#retire(true);
					return;
				}
				this.#saveAs(message.saveAsId, message.defaultPath);
				break;
		}
	};

	#saveAs(saveAsId: number, defaultPath: string): void {
		const answer = (path: string | null): void => {
			if (this.#disposed) return;
			const message: DesktopFileHostMainMessage = {
				path,
				saveAsId,
				type: 'desktop-file-host-save-as-answered',
			};
			this.#port.postMessage(message);
		};
		if (this.#savingAs) {
			answer(null);
			return;
		}
		this.#savingAs = true;
		void this.#runtime
			.saveAs(defaultPath)
			.then(
				(path) => (path !== null && isAbsolute(path) ? path : null),
				() => null,
			)
			.then((path) => {
				this.#savingAs = false;
				answer(path);
			});
	}

	#retire(closePort: boolean): void {
		if (this.#disposed) return;
		this.#disposed = true;
		this.#port.off('message', this.#handleMessage);
		this.#port.off('close', this.#handleClose);
		if (closePort) this.#port.close();
		this.#runtime.ended();
	}
}
