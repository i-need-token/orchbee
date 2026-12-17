import {
	DesktopWebPagesRendererMessageSchema,
	type DesktopWebPagesMainMessage,
	type DesktopWebPagesRendererMessage,
} from '@orchbee/desktop-client-protocol';
import {
	app,
	shell,
	type BrowserWindow,
	type DownloadItem,
	type MessagePortMain,
	type Rectangle,
	type View,
} from 'electron';

import { containListenerFault, type DesktopDiagnosticRecorder } from '../diagnostics';
import {
	DesktopWebPage,
	type DesktopWebPageEntry,
	type DesktopWebPageHost,
} from './DesktopWebPage';
import {
	answerOf,
	type PageHostReport,
	type PageOperation,
	type PageOperationAnswer,
	type PageOperator,
} from './page-operations';
import { clearPartition, pagePartition } from './page-partitions';

type LayoutMessage = Extract<
	DesktopWebPagesRendererMessage,
	{ type: 'desktop-web-pages-layout-changed' }
>;
type Slot = LayoutMessage['slots'][number];
type Key = Extract<
	DesktopWebPagesRendererMessage,
	{ type: 'desktop-web-pages-keys-changed' }
>['keys'][number];

/** How many downloads of this window's pages the document can still cancel or show. */
const KEPT_DOWNLOADS = 64;
/**
 * How long a page that unloaded for the Server stays unloaded while its content stays as it was:
 * the Server's change failed then, and the page loads again where the layout shows it.
 */
const UNLOADED_MILLISECONDS = 5_000;

/** One document's web-pages port, open until that document ends or another attaches. */
interface Attachment {
	open: boolean;
	readonly port: MessagePortMain;
}

/** A page that unloaded for the Server, until the Server's change shows in the catalog. */
interface UnloadedPage {
	readonly page: DesktopWebPage;
	readonly timer: NodeJS.Timeout;
}

/** The place of a page's popup: the page's own, below the header the document draws over it. */
function popupArea(slot: Slot): Slot['bounds'] {
	const header = Math.min(slot.popupHeaderHeight, slot.bounds.height);
	return { ...slot.bounds, height: slot.bounds.height - header, y: slot.bounds.y + header };
}

/** The document's CSS pixels as the window's device-independent pixels, at the document's zoom. */
function windowBounds(bounds: Slot['bounds'], zoom: number): Rectangle {
	const x = Math.round(bounds.x * zoom);
	const y = Math.round(bounds.y * zoom);
	return {
		height: Math.round((bounds.y + bounds.height) * zoom) - y,
		width: Math.round((bounds.x + bounds.width) * zoom) - x,
		x,
		y,
	};
}

/**
 * The web pages of one window, shown over its document: one display for every page, whose place,
 * stacking and cover the document's layout decides. Pages outlive a document: a reload, or a renderer
 * crash, hides them until the next document lays them out, and that document's first catalog closes
 * the ones whose content left. A document of another Session closes them all.
 *
 * The keyboard stays where the person put it. A page never takes it by navigating, the document lets
 * go of its own focused element when a page takes it, a window activated again gives it back to the
 * page the person was in, and a page that stops taking input, covered, hidden, closed or showing a
 * card, gives it back to the document. The keys the document keeps reach it from any page.
 */
export class DesktopWebPages {
	readonly #window: BrowserWindow;
	readonly #recordEvent: DesktopDiagnosticRecorder;
	/** Whether Chromium's sandbox contains the pages: Linux runs without it where the system refuses it. */
	readonly #sandboxed = !app.commandLine.hasSwitch('no-sandbox');
	readonly #pages = new Map<string, DesktopWebPage>();
	readonly #host: DesktopWebPageHost;
	#catalog = new Map<string, DesktopWebPageEntry>();
	/** Where a page whose machine or profile changed opens again, once the layout shows it. */
	readonly #reopenAt = new Map<string, string>();
	/** The Temporary partitions a page used, cleared once no content of the catalog uses them. */
	readonly #temporaryPartitions = new Set<string>();
	#slots: readonly Slot[] = [];
	#keys: readonly Key[] = [];
	/** The Session the pages belong to, which names their partitions. */
	#sessionName: string | null = null;
	#document: Attachment | null = null;
	/** The page that has the keyboard, and the one that had it when the window was deactivated. */
	#keyboard: DesktopWebPage | null = null;
	#keyboardAtBlur: DesktopWebPage | null = null;
	/** The shown pages bottom to top, as the window's views stack them. */
	#stack: readonly DesktopWebPage[] = [];
	#downloadIds = 0;
	readonly #downloads = new Map<number, { readonly item: DownloadItem; readonly path: string }>();
	readonly #unloaded = new Map<string, UnloadedPage>();
	/** What the page host reported last of each content, and where its reports go. */
	readonly #reported = new Map<string, string>();
	#reportListener: ((report: PageHostReport) => void) | null = null;

	constructor(window: BrowserWindow, recordEvent: DesktopDiagnosticRecorder) {
		this.#window = window;
		this.#recordEvent = recordEvent;
		this.#host = {
			downloadStarted: (item, path) => this.#downloadStarted(item, path),
			hasKeyboard: (page) => this.#keyboard === page,
			keyboardReturned: (page) => {
				if (!this.#window.isDestroyed() && this.#window.isFocused()) page.focus();
			},
			focused: (page) => {
				this.#keyboard = page;
				this.#send({ contentId: page.contentId, type: 'desktop-web-page-focused' });
			},
			inputChanged: (page) => {
				if (this.#keyboard === page && !page.takesInput) this.#returnKeyboard();
			},
			keyPressed: (page, input) => {
				const key = this.#keys.find(
					(candidate) =>
						candidate.code === input.code &&
						candidate.alt === input.alt &&
						candidate.control === input.control &&
						candidate.meta === input.meta &&
						candidate.shift === input.shift,
				);
				if (key === undefined || this.#document === null) return false;
				if (key.takesKeyboard) this.#returnKeyboard();
				this.#send({
					contentId: page.contentId,
					keyId: key.keyId,
					type: 'desktop-web-page-key-pressed',
				});
				return true;
			},
			keyboardRefused: (page) => {
				// The keyboard goes back where the person had it; a window they left gets theirs back
				// when they return, as Electron hands the document the keyboard then.
				if (this.#keyboard === page || this.#window.isDestroyed() || !this.#window.isFocused())
					return;
				const holder = this.#keyboard;
				if (holder !== null && holder.takesInput) holder.focus();
				else this.#returnKeyboard();
			},
			recordEvent,
			reportChanged: (page) => {
				if (this.#pages.get(page.contentId) === page) this.#report(page.contentId);
			},
			send: (message) => this.#send(message),
			viewsChanged: (page, keyboardLeft) => this.#viewsChanged(page, keyboardLeft),
		};
		window.webContents.on('focus', () => {
			this.#keyboard = null;
		});
		window.on('blur', () => {
			this.#keyboardAtBlur = this.#keyboard;
		});
		// Electron gives the keyboard to the document whenever the window is activated.
		window.on('focus', () => this.#keyboardAtBlur?.focus());
	}

	/**
	 * Serves one document of Session `sessionName` over `port` until what this returns closes it, or
	 * another document attaches. Its first message says whether the sandbox contains the pages; every
	 * running page's state follows.
	 */
	attach(port: MessagePortMain, sessionName: string): { close(): void } {
		this.#detach();
		if (
			this.#sessionName !== null &&
			this.#sessionName.toLowerCase() !== sessionName.toLowerCase()
		) {
			this.#closeAll();
		}
		this.#sessionName = sessionName;
		const attachment: Attachment = { open: true, port };
		this.#document = attachment;
		let dropRecorded = false;
		port.on(
			'message',
			containListenerFault(
				this.#recordEvent,
				'port-web-pages',
				({ data }: { readonly data: unknown }) => {
					if (!attachment.open) return;
					const message = DesktopWebPagesRendererMessageSchema.safeParse(data);
					if (message.success) {
						this.#receive(message.data);
					} else if (!dropRecorded) {
						dropRecorded = true;
						this.#recordEvent('warning', 'web-pages-message-dropped');
					}
				},
				undefined,
			),
		);
		port.start();
		this.#send({ sandboxed: this.#sandboxed, type: 'desktop-web-pages-ready' });
		for (const page of this.#pages.values()) page.report();
		return {
			close: () => {
				if (this.#document === attachment) this.#detach();
			},
		};
	}

	/** A document that shows no pages, as one of a Session without them: every page closes. */
	release(): void {
		this.#detach();
		this.#closeAll();
		this.#sessionName = null;
	}

	/** The window closed. */
	dispose(): void {
		this.release();
	}

	/**
	 * Runs `operation` on the page of content `contentId` for `operator`, within `timeoutMs`; a page
	 * no window showed yet loads for it where nobody sees it.
	 */
	operate(
		contentId: string,
		operator: PageOperator,
		operation: PageOperation,
		timeoutMs: number,
	): Promise<PageOperationAnswer> {
		const deadline = Date.now() + timeoutMs;
		const entry = this.#catalog.get(contentId);
		if (entry === undefined) {
			return Promise.resolve(answerOf({ kind: 'failed', reason: 'content-unavailable' }));
		}
		this.#holdUnloaded(contentId, null);
		const page = this.#pages.get(contentId) ?? this.#open(entry);
		if (page === null) return Promise.resolve(answerOf({ kind: 'failed', reason: 'unavailable' }));
		return page.operate(operator, operation, deadline);
	}

	/**
	 * Runs the leave check of content `contentId`'s page, which the Server is about to close or load
	 * again elsewhere, and unloads it, unless the page asks before it is left: then it stays, and
	 * this answers false.
	 */
	async unload(contentId: string): Promise<boolean> {
		const page = this.#pages.get(contentId);
		if (page === undefined) return true;
		const left = await page.unload();
		if (!left || this.#pages.get(contentId) !== page) return left;
		const address = page.address;
		this.#close(page);
		if (this.#catalog.has(contentId) && address !== undefined) {
			this.#reopenAt.set(contentId, address);
		}
		this.#holdUnloaded(contentId, page);
		this.#clearTemporaryPartitions();
		this.#report(contentId);
		return true;
	}

	/**
	 * Closes every page's debug connection, as when Agents may no longer use web pages: their
	 * programs' connections end and their tokens are void.
	 */
	closeDebugConnections(): void {
		for (const page of this.#pages.values()) page.closeDebugConnection();
	}

	/**
	 * Loads content `contentId` again where a window shows it, after its unload for a close or a move
	 * that did not happen after all.
	 */
	reload(contentId: string): void {
		if (!this.#unloaded.has(contentId)) return;
		this.#holdUnloaded(contentId, null);
		this.#layout();
	}

	/**
	 * Sends `listener` what the page host reports of every content of the catalog now, then each
	 * change of it; null stops the reports.
	 */
	followReports(listener: ((report: PageHostReport) => void) | null): void {
		this.#reportListener = listener;
		this.#reported.clear();
		for (const contentId of this.#catalog.keys()) this.#report(contentId);
	}

	#receive(message: DesktopWebPagesRendererMessage): void {
		switch (message.type) {
			case 'desktop-web-pages-catalog-changed':
				this.#catalogChanged(message.pages);
				return;
			case 'desktop-web-pages-layout-changed':
				this.#slots = message.slots;
				this.#layout();
				return;
			case 'desktop-web-pages-keys-changed':
				this.#keys = message.keys;
				return;
			case 'desktop-web-pages-window-focus-requested':
				this.#window.webContents.focus();
				return;
			case 'desktop-web-page-download-cancel-requested': {
				const download = this.#downloads.get(message.downloadId);
				if (download?.item.getState() === 'progressing') download.item.cancel();
				return;
			}
			case 'desktop-web-page-download-reveal-requested': {
				const download = this.#downloads.get(message.downloadId);
				if (download?.item.getState() === 'completed') shell.showItemInFolder(download.path);
				return;
			}
			default:
				this.#receiveForPage(message);
		}
	}

	#receiveForPage(
		message: Extract<DesktopWebPagesRendererMessage, { readonly contentId: string }>,
	): void {
		const page = this.#pages.get(message.contentId);
		if (page === undefined) return;
		switch (message.type) {
			case 'desktop-web-page-focus-requested':
				page.focus();
				return;
			case 'desktop-web-page-still-shown':
				page.stillShown(message.stillId);
				return;
			case 'desktop-web-page-navigation-requested':
				page.navigate(message.navigation);
				return;
			case 'desktop-web-page-zoom-requested':
				page.zoom(message.zoom);
				return;
			case 'desktop-web-page-find-requested':
				page.find(message.text, message.forward, message.next, message.matchCase);
				return;
			case 'desktop-web-page-find-ended':
				page.endFind();
				return;
			case 'desktop-web-page-devtools-requested':
				page.toggleDevTools();
				return;
			case 'desktop-web-page-permission-answered':
				page.answerPermission(message.promptId, message.allow);
				return;
			case 'desktop-web-page-certificate-accepted':
				page.acceptCertificate(message.promptId);
				return;
			case 'desktop-web-page-authentication-answered':
				page.answerAuthentication(message.promptId, message.credentials);
				return;
			case 'desktop-web-page-dialog-answered':
				page.answerDialog(message.dialogId, message.accept);
				return;
			case 'desktop-web-page-debug-connection-close-requested':
				page.closeDebugConnection();
				return;
			case 'desktop-web-page-popup-close-requested':
				page.closePopup(message.popupId);
				return;
		}
	}

	#catalogChanged(entries: readonly DesktopWebPageEntry[]): void {
		this.#catalog = new Map(entries.map((entry) => [entry.contentId, entry]));
		for (const [contentId, page] of this.#pages) {
			const entry = this.#catalog.get(contentId);
			if (entry !== undefined && page.serves(entry)) continue;
			// A machine or profile change is a new page instance, opened again at the address it had.
			const address = page.address;
			this.#close(page);
			if (entry !== undefined && address !== undefined) this.#reopenAt.set(contentId, address);
		}
		for (const [contentId, { page }] of this.#unloaded) {
			// The Server's change for which the page unloaded arrived.
			const entry = this.#catalog.get(contentId);
			if (entry === undefined || !page.serves(entry)) this.#holdUnloaded(contentId, null);
		}
		for (const contentId of this.#reopenAt.keys()) {
			if (!this.#catalog.has(contentId)) this.#reopenAt.delete(contentId);
		}
		for (const contentId of this.#reported.keys()) {
			if (!this.#catalog.has(contentId)) this.#reported.delete(contentId);
		}
		this.#clearTemporaryPartitions();
		this.#layout();
		for (const contentId of this.#catalog.keys()) this.#report(contentId);
	}

	/** Places every page the layout shows, opening it first, hides the rest, and stacks them in order. */
	#layout(): void {
		if (this.#window.isDestroyed()) return;
		const zoom = this.#window.webContents.getZoomFactor();
		const stack: DesktopWebPage[] = [];
		for (const slot of this.#slots) {
			const entry = this.#catalog.get(slot.contentId);
			if (entry === undefined || this.#unloaded.has(slot.contentId)) continue;
			const page = this.#pages.get(slot.contentId) ?? this.#open(entry);
			if (page === null) continue;
			const bounds = windowBounds(slot.bounds, zoom);
			page.place({ bounds, popupBounds: windowBounds(popupArea(slot), zoom) }, slot.covered);
			stack.push(page);
		}
		for (const page of this.#pages.values()) {
			if (!stack.includes(page)) page.place(null, false);
		}
		this.#stack = stack;
		this.#restack();
	}

	/** Stacks the shown pages' views as the layout orders them, each page's popups over it. */
	#restack(): void {
		if (this.#window.isDestroyed()) return;
		const wanted = this.#stack.flatMap((page) => page.views);
		const held = new Set<View>(wanted);
		const order = this.#window.contentView.children.filter((view) => held.has(view));
		if (order.length === wanted.length && order.every((view, index) => view === wanted[index])) {
			return;
		}
		// Adding a view the window holds already moves it to the top.
		for (const view of wanted) this.#window.contentView.addChildView(view);
	}

	/** A page's popup opened or closed: it stacks over the page, and the keyboard follows it. */
	#viewsChanged(page: DesktopWebPage, keyboardLeft: boolean): void {
		if (this.#stack.includes(page)) this.#restack();
		// The keyboard moves into a popup the page opens and back once it closes, as Chrome's follows
		// the window; a window the person left gives it back when they return.
		if (!keyboardLeft && this.#keyboard !== page) return;
		if (this.#window.isDestroyed() || !this.#window.isFocused()) return;
		if (page.takesInput) page.focus();
		else this.#returnKeyboard();
	}

	#open(entry: DesktopWebPageEntry): DesktopWebPage | null {
		if (this.#sessionName === null) return null;
		const page = new DesktopWebPage(
			this.#window,
			this.#host,
			this.#sessionName,
			entry,
			this.#reopenAt.get(entry.contentId) ?? entry.url,
		);
		this.#reopenAt.delete(entry.contentId);
		this.#pages.set(entry.contentId, page);
		if (entry.profile.kind === 'temporary') this.#temporaryPartitions.add(page.partition);
		return page;
	}

	#close(page: DesktopWebPage): void {
		page.close();
		this.#pages.delete(page.contentId);
		this.#stack = this.#stack.filter((shown) => shown !== page);
		if (this.#keyboardAtBlur === page) this.#keyboardAtBlur = null;
		if (this.#keyboard === page) this.#returnKeyboard();
		this.#report(page.contentId);
	}

	#closeAll(): void {
		// The pages leave with the catalog, so none of them reports as not loaded.
		this.#catalog = new Map();
		this.#reported.clear();
		// A map deleted from while it is iterated still visits every remaining entry.
		for (const page of this.#pages.values()) this.#close(page);
		for (const contentId of this.#unloaded.keys()) this.#holdUnloaded(contentId, null);
		this.#reopenAt.clear();
		this.#clearTemporaryPartitions();
	}

	/**
	 * Keeps content `contentId` unloaded for a while after its page `page` unloaded, or lets the
	 * layout load it again for null.
	 */
	#holdUnloaded(contentId: string, page: DesktopWebPage | null): void {
		const held = this.#unloaded.get(contentId);
		if (held !== undefined) {
			clearTimeout(held.timer);
			this.#unloaded.delete(contentId);
		}
		if (page === null) return;
		const timer = setTimeout(() => {
			if (this.#unloaded.get(contentId)?.timer !== timer) return;
			this.#unloaded.delete(contentId);
			this.#layout();
		}, UNLOADED_MILLISECONDS);
		this.#unloaded.set(contentId, { page, timer });
	}

	/** What the page host reports of content `contentId`: one without a page is not loaded. */
	#hostReport(contentId: string): PageHostReport {
		return (
			this.#pages.get(contentId)?.hostReport() ?? {
				confirmsLeaving: false,
				contentId,
				debugConnection: false,
				state: { kind: 'placed' },
			}
		);
	}

	/** Tells the page host's listener what changed of content `contentId`, if anything did. */
	#report(contentId: string): void {
		const listener = this.#reportListener;
		if (listener === null || !this.#catalog.has(contentId)) return;
		const report = this.#hostReport(contentId);
		const text = JSON.stringify(report);
		if (this.#reported.get(contentId) === text) return;
		this.#reported.set(contentId, text);
		listener(report);
	}

	/** A Temporary instance keeps nothing once no content of the catalog and no page uses it. */
	#clearTemporaryPartitions(): void {
		const sessionName = this.#sessionName;
		const used = new Set([...this.#pages.values()].map((page) => page.partition));
		for (const entry of this.#catalog.values()) {
			if (sessionName !== null && entry.profile.kind === 'temporary') {
				used.add(pagePartition(sessionName, entry.profile, entry.machine));
			}
		}
		for (const partition of this.#temporaryPartitions) {
			if (used.has(partition)) continue;
			clearPartition(partition);
			this.#temporaryPartitions.delete(partition);
		}
	}

	/** The document takes the keyboard again, unless the person is in another application. */
	#returnKeyboard(): void {
		this.#keyboard = null;
		if (!this.#window.isDestroyed() && this.#window.isFocused()) this.#window.webContents.focus();
		else this.#keyboardAtBlur = null;
	}

	#detach(): void {
		const attachment = this.#document;
		if (attachment === null) return;
		attachment.open = false;
		attachment.port.close();
		this.#document = null;
		this.#slots = [];
		this.#keys = [];
		this.#layout();
	}

	#downloadStarted(item: DownloadItem, path: string): number {
		this.#downloadIds += 1;
		this.#downloads.set(this.#downloadIds, { item, path });
		if (this.#downloads.size > KEPT_DOWNLOADS) {
			// The oldest finished download goes first, else the oldest of all.
			let dropped: number | undefined;
			for (const [downloadId, download] of this.#downloads) {
				if (download.item.getState() === 'progressing') continue;
				dropped = downloadId;
				break;
			}
			dropped ??= this.#downloads.keys().next().value;
			if (dropped !== undefined) this.#downloads.delete(dropped);
		}
		return this.#downloadIds;
	}

	#send(message: DesktopWebPagesMainMessage): void {
		if (this.#document?.open === true) this.#document.port.postMessage(message);
	}
}
