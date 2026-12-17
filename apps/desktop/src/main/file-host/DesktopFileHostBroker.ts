import { isAbsolute } from 'node:path';

import {
	DesktopFileHostRendererMessageSchema,
	type DesktopFileHostMainMessage,
	type DesktopFileHostRendererMessage,
	type DesktopFrameKey,
} from '@orchbee/desktop-client-protocol';
import type { Input, MessageEvent, MessagePortMain } from 'electron';

import { DesktopFileDownload } from './DesktopFileDownload';

type DownloadRequest = Extract<
	DesktopFileHostRendererMessage,
	{ readonly type: 'desktop-file-host-download-requested' }
>;
type DownloadStep = Extract<
	DesktopFileHostRendererMessage,
	{ readonly type: 'desktop-file-host-download-step' }
>;

/** What Main does on this computer for the File Bar of one document. */
export interface DesktopFileHostRuntime {
	/**
	 * Shows the system's save dialog over the window for a download, starting at its name, and answers
	 * the absolute path chosen, or null when the person cancelled it.
	 */
	readonly chooseDownload: (
		request: Pick<DownloadRequest, 'button' | 'name' | 'title'>,
	) => Promise<string | null>;
	/** Keeps the unsaved edits the page leaves to the window's next document; null without any. */
	readonly editsLeft: (edits: string | null) => void;
	/** Hears that the page took the edits it was returned, which it leaves again as it ends. */
	readonly editsTaken: () => void;
	/** Hears that the port ended, so the page can no longer answer a question about a quit. */
	readonly ended: () => void;
	/** Brings the window to the front, unless it runs hidden. */
	readonly focusWindow: () => void;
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
 * computer's file manager, shows one save dialog at a time, writes the downloads the person chose a
 * place for, which the port's end calls off, keeps whether the File Bar holds unsaved work, and
 * carries the questions about a quit and about a reload, the edits a document leaves as it ends and
 * the ones the document before it left, and the keys pressed in the page's frames. Only a faulty page
 * sends a message that does not parse or a path that is not absolute, so either ends the port.
 */
export class DesktopFileHostBroker {
	/** A save dialog shows, so another request is answered at once without one. */
	#choosing = false;
	#disposed = false;
	/** The downloads that neither finished nor were called off, by number. */
	readonly #downloads = new Map<number, DesktopFileDownload>();
	/** The keys the page keeps while a frame of its own has the keyboard. */
	#frameKeys: readonly DesktopFrameKey[] = [];
	#lastReloadId = 0;
	readonly #port: MessagePortMain;
	/** The questions about a reload the page has yet to answer, by number. */
	readonly #reloads = new Map<number, (proceed: boolean) => void>();
	readonly #runtime: DesktopFileHostRuntime;
	#started = false;
	#unsaved = false;

	constructor(port: MessagePortMain, runtime: DesktopFileHostRuntime) {
		this.#port = port;
		this.#runtime = runtime;
	}

	/** Whether the File Bar holds unsaved work, as the page last said; never once the port ended. */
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

	/**
	 * Asks the page whether a quit may go ahead, naming the web pages that asked before they were
	 * left; false once the port has ended or before it starts.
	 */
	askQuit(quitId: number, pages: readonly string[]): boolean {
		return this.#post({ pages: [...pages], quitId, type: 'desktop-file-host-quit-requested' });
	}

	/**
	 * Settles whether the window may reload by itself: without unsaved work at once, else as the page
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

	/** Whether the page keeps the key pressed in a frame of its own. */
	keepsFrameKey({ alt, code, control, meta, shift }: Input): boolean {
		return this.#frameKeys.some(
			(key) =>
				key.code === code &&
				key.alt === alt &&
				key.control === control &&
				key.meta === meta &&
				key.shift === shift,
		);
	}

	/** Hands the page a key pressed in a frame of its own, which only that frame would hear. */
	pressFrameKey({ alt, code, control, isAutoRepeat, key, meta, shift }: Input): void {
		this.#post({
			key: { alt, code, control, meta, name: key, repeat: isAutoRepeat, shift },
			type: 'desktop-file-host-frame-key-pressed',
		});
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
			case 'desktop-file-host-download-requested':
				this.#chooseDownload(message);
				break;
			case 'desktop-file-host-download-step':
				this.#downloadStep(message);
				break;
			case 'desktop-file-host-download-cancelled':
				void this.#downloads.get(message.downloadId)?.cancel();
				this.#downloads.delete(message.downloadId);
				break;
			case 'desktop-file-host-focus-requested':
				this.#runtime.focusWindow();
				break;
			case 'desktop-file-host-frame-keys-changed':
				this.#frameKeys = message.keys;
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
		this.#choose(
			() => this.#runtime.saveAs(defaultPath),
			(path) => {
				this.#post({ path, saveAsId, type: 'desktop-file-host-save-as-answered' });
			},
		);
	}

	#chooseDownload({ button, downloadId, name, title }: DownloadRequest): void {
		this.#choose(
			() => this.#runtime.chooseDownload({ button, name, title }),
			(path) => {
				if (this.#disposed) return;
				if (path !== null) this.#downloads.set(downloadId, new DesktopFileDownload(path));
				this.#post({
					chosen: path !== null,
					downloadId,
					type: 'desktop-file-host-download-answered',
				});
			},
		);
	}

	#downloadStep({ downloadId, step, stepId }: DownloadStep): void {
		const taken =
			this.#downloads.get(downloadId)?.step(step) ?? Promise.resolve('cancelled' as const);
		void taken.then((failure) => {
			if (step.kind === 'finish' && failure === null) this.#downloads.delete(downloadId);
			this.#post({ failure, stepId, type: 'desktop-file-host-download-stepped' });
		});
	}

	/** Shows a save dialog, unless one shows, and answers the absolute path it chose, or null. */
	#choose(show: () => Promise<string | null>, answer: (path: string | null) => void): void {
		if (this.#choosing) {
			answer(null);
			return;
		}
		this.#choosing = true;
		void show()
			.then(
				(path) => (path !== null && isAbsolute(path) ? path : null),
				() => null,
			)
			.then((path) => {
				this.#choosing = false;
				answer(path);
			});
	}

	#retire(closePort: boolean): void {
		if (this.#disposed) return;
		this.#disposed = true;
		for (const download of this.#downloads.values()) void download.cancel();
		this.#downloads.clear();
		this.#port.off('message', this.#handleMessage);
		this.#port.off('close', this.#handleClose);
		if (closePort) this.#port.close();
		const reloads = [...this.#reloads.values()];
		this.#reloads.clear();
		for (const settle of reloads) settle(false);
		this.#runtime.ended();
	}
}
