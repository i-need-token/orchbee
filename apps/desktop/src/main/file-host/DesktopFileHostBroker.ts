import { isAbsolute } from 'node:path';

import {
	DesktopFileHostRendererMessageSchema,
	type DesktopFileHostMainMessage,
} from '@orchbee/desktop-client-protocol';
import type { MessageEvent, MessagePortMain } from 'electron';

/** What Main does on this computer for the File Bar of one document. */
export interface DesktopFileHostRuntime {
	/** Keeps the unsaved edits the page leaves to the window's next document; null without any. */
	readonly editsLeft: (edits: string | null) => void;
	/** Hears that the page took the edits it was returned, which it leaves again as it ends. */
	readonly editsTaken: () => void;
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
 * unsaved edits, and carries the questions about a quit and about a reload, the edits a document
 * leaves as it ends and the ones the document before it left. Only a faulty page sends a message
 * that does not parse or a path that is not absolute, so either ends the port.
 */
export class DesktopFileHostBroker {
	#disposed = false;
	#lastReloadId = 0;
	readonly #port: MessagePortMain;
	/** The questions about a reload the page has yet to answer, by number. */
	readonly #reloads = new Map<number, (proceed: boolean) => void>();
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
		return this.#post({ quitId, type: 'desktop-file-host-quit-requested' });
	}

	/**
	 * Settles whether the window may reload by itself: without unsaved edits at once, else as the page
	 * answers, which leaves the edits for the next document where it can; false as the port ends.
	 */
	askReload(): Promise<boolean> {
		if (!this.unsaved) return Promise.resolve(true);
		this.#lastReloadId += 1;
		const reloadId = this.#lastReloadId;
		if (!this.#post({ reloadId, type: 'desktop-file-host-reload-requested' })) {
			return Promise.resolve(false);
		}
		return new Promise((resolve) => this.#reloads.set(reloadId, resolve));
	}

	/** Gives the page the unsaved edits the window's last document left. */
	returnEdits(edits: string): void {
		this.#post({ edits, type: 'desktop-file-host-edits-returned' });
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
			case 'desktop-file-host-reload-answered':
				this.#reloads.get(message.reloadId)?.(message.proceed);
				this.#reloads.delete(message.reloadId);
				break;
			case 'desktop-file-host-edits-left':
				this.#runtime.editsLeft(message.edits);
				break;
			case 'desktop-file-host-edits-taken':
				this.#runtime.editsTaken();
				break;
		}
	};

	/** Posts to the page; false once the port has ended or before it starts. */
	#post(message: DesktopFileHostMainMessage): boolean {
		if (!this.#started || this.#disposed) return false;
		this.#port.postMessage(message);
		return true;
	}

	#saveAs(saveAsId: number, defaultPath: string): void {
		const answer = (path: string | null): void => {
			this.#post({ path, saveAsId, type: 'desktop-file-host-save-as-answered' });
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
		const reloads = [...this.#reloads.values()];
		this.#reloads.clear();
		for (const settle of reloads) settle(false);
		this.#runtime.ended();
	}
}
