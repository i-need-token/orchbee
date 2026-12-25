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

import type { WindowContextMenus } from '../context-menus';
import { containListenerFault, type DesktopDiagnosticRecorder } from '../diagnostics';
import {
	DesktopWebPage,
	type DesktopWebPageEntry,
	type DesktopWebPageHost,
	type DesktopWebPageRoute,
} from './DesktopWebPage';
import {
	answerOf,
	type PageHostReport,
	type PageOperation,
	type PageOperationAnswer,
	type PageOperator,
} from './page-operations';
import {
	clearPartition,
	clearProfilePartitions,
	discardProfilePartitions,
	pagePartition,
	type DesktopWebPageProfile,
} from './page-partitions';
import { pageMenuRows } from './pageMenuRows';

type LayoutMessage = Extract<
	DesktopWebPagesRendererMessage,
	{ type: 'desktop-web-pages-layout-changed' }
>;
type Slot = LayoutMessage['slots'][number];
type Key = Extract<
	DesktopWebPagesRendererMessage,
	{ type: 'desktop-web-pages-keys-changed' }
>['keys'][number];
type PeekRequest = Extract<
	DesktopWebPagesRendererMessage,
	{ type: 'desktop-web-peek-open-requested' }
>;
type ClearRequest = Extract<
	DesktopWebPagesRendererMessage,
	{ type: 'desktop-web-profile-clear-requested' }
>;
type ClearOutcome = Extract<
	DesktopWebPagesMainMessage,
	{ type: 'desktop-web-profile-cleared' }
>['outcome'];

/** What a window's Peek asks the Server for its page, through the page host. */
interface PeekRegistration {
	readonly clientId: string;
	readonly machine: string;
	readonly opener?: PeekRequest['opener'];
	readonly profile: PeekRequest['profile'];
	readonly url: string;
}

/** Where the page host's reports go: each change of a content's report, and the content's end. */
export interface PageReports {
	report(report: PageHostReport): void;
	/** Content `contentId` left the window's pages, which report nothing more of it. */
	forget(contentId: string): void;
}

/** The page host's side of the window's Peek pages, which the Server names and lists. */
export interface PeekRegistrar {
	/** Asks the Server to name a Peek's page and settle its profile; null when it names none. */
	register(registration: PeekRegistration): Promise<{
		readonly contentId: string;
		readonly profile: DesktopWebPageProfile;
	} | null>;
	/** A Peek's page the Server named ended without entering the layout. */
	end(contentId: string): void;
}

/** The window's Peek: the document's number for it, and its page once the Server named it. */
interface Peek {
	readonly peekId: number;
	readonly request: PeekRequest;
	readonly registrar: PeekRegistrar;
	page: DesktopWebPage | null;
	/** Whether its page runs its leave check for a close. */
	leaving: boolean;
}

/** One key for each profile's logins, as its partitions share them. */
function loginsKey(profile: DesktopWebPageProfile | ClearRequest['profile']): string {
	switch (profile.kind) {
		case 'default':
			return 'default';
		case 'named':
			return `named\n${profile.profileId}`;
		case 'temporary':
			return `temporary\n${profile.temporaryId}`;
	}
}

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

/** Why a page that opens again takes the keyboard: the one before had it, or the document asked since. */
type KeyboardClaim = 'asked' | 'had';

/** A page that unloaded for the Server, until the Server's change shows in the catalog. */
interface UnloadedPage {
	keyboard: KeyboardClaim | null;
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
	/** Whether Agents may use pages; while they may not, no page opens a debug connection. */
	#agentPages = true;
	#slots: readonly Slot[] = [];
	#keys: readonly Key[] = [];
	/** The Session the pages belong to, which names their partitions. */
	#sessionName: string | null = null;
	#document: Attachment | null = null;
	/** The page that has the keyboard, and the one that gets it once the window is activated again. */
	#keyboard: DesktopWebPage | null = null;
	#keyboardAtBlur: DesktopWebPage | null = null;
	/** The content whose page takes the keyboard in the next layout. */
	#keyboardAwaited: { readonly claim: KeyboardClaim; readonly contentId: string } | null = null;
	/** Whether Electron hands a page the keyboard now because the document asked for it. */
	#focusRequested = false;
	/** The shown pages bottom to top, as the window's views stack them. */
	#stack: readonly DesktopWebPage[] = [];
	#downloadIds = 0;
	readonly #downloads = new Map<number, { readonly item: DownloadItem; readonly path: string }>();
	readonly #unloaded = new Map<string, UnloadedPage>();
	/** The contents whose pages `leaveAll` unloaded, which `keepAll` loads again. */
	readonly #leftAll = new Set<string>();
	/** What the page host reported last of each content, and where its reports go. */
	readonly #reported = new Map<string, string>();
	#reportListener: PageReports | null = null;
	/** Whether the window holds a page or a Peek, and who learns when that changes. */
	#demanded = false;
	#demandListener: ((demanded: boolean) => void) | null = null;
	/** The window's Peek, while one is open, and what names Peek pages. */
	#peek: Peek | null = null;
	#registrar: PeekRegistrar | null = null;
	/** What opens a port on a remote machine, while the page host's process serves the window. */
	#openPort: DesktopWebPageHost['machinePort'] | null = null;
	/** The profiles whose logins are being cleared, whose pages open again only once they are. */
	readonly #clearing = new Set<string>();
	/** How the pages of each remote machine reach the network, as the page host said last. */
	readonly #routes = new Map<string, DesktopWebPageRoute>();
	/** The remote machines of the window's pages, and who learns when they change. */
	#machines: readonly string[] = [];
	#machinesListener: ((machines: readonly string[]) => void) | null = null;

	/** `menus` opens a right click's menu in a page, and `openExternal` an address in the person's browser. */
	constructor(
		window: BrowserWindow,
		menus: WindowContextMenus,
		openExternal: (url: string) => void,
		recordEvent: DesktopDiagnosticRecorder,
	) {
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
				this.#send({
					contentId: page.contentId,
					requested: this.#focusRequested,
					type: 'desktop-web-page-focused',
				});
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
			pressed: (page) => {
				this.#send({ contentId: page.contentId, type: 'desktop-web-page-pressed' });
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
			machinePort: (machine, near, ended) =>
				this.#openPort?.(machine, near, ended) ?? Promise.resolve(null),
			openMenu: (surface, params, addresses) =>
				menus.open(
					pageMenuRows(menus, surface, params, {
						...addresses,
						openInSystemBrowser: openExternal,
					}),
					params,
					surface.view.getBounds(),
				),
			recordEvent,
			reportChanged: (page) => {
				if (this.#page(page.contentId) === page) this.#report(page.contentId);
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
	 * Runs `operation` on the page of content `contentId` for `operator`, within `timeoutMs`, until
	 * `withdrawal` aborts it; a page no window showed yet loads for it where nobody sees it.
	 */
	operate(
		contentId: string,
		operator: PageOperator,
		operation: PageOperation,
		timeoutMs: number,
		withdrawal: AbortSignal,
	): Promise<PageOperationAnswer> {
		if (operation.kind === 'cdp-start' && !this.#agentPages) {
			return Promise.resolve(answerOf({ kind: 'failed', reason: 'agent-pages-disabled' }));
		}
		const deadline = Date.now() + timeoutMs;
		const peekPage = this.#peek?.page;
		if (peekPage?.contentId === contentId) {
			return peekPage.operate(operator, operation, deadline, withdrawal);
		}
		const entry = this.#catalog.get(contentId);
		if (entry === undefined) {
			return Promise.resolve(answerOf({ kind: 'failed', reason: 'content-unavailable' }));
		}
		this.#holdUnloaded(contentId, null);
		const page = this.#pages.get(contentId) ?? this.#open(entry);
		if (page === null) return Promise.resolve(answerOf({ kind: 'failed', reason: 'unavailable' }));
		return page.operate(operator, operation, deadline, withdrawal);
	}

	/**
	 * Runs the leave check of content `contentId`'s page, which the Server is about to close or load
	 * again elsewhere, and unloads it, unless the page asks before it is left: then it stays, and
	 * this answers false.
	 */
	async unload(contentId: string): Promise<boolean> {
		const page = this.#pages.get(contentId);
		if (page === undefined) return true;
		const keyboard = this.#holdsKeyboard(page) ? 'had' : null;
		const left = await page.unload();
		if (!left || this.#pages.get(contentId) !== page) return left;
		const address = page.address;
		this.#close(page);
		if (this.#catalog.has(contentId) && address !== undefined) {
			this.#reopenAt.set(contentId, address);
		}
		this.#holdUnloaded(contentId, page, keyboard);
		this.#clearTemporaryPartitions();
		this.#report(contentId);
		return true;
	}

	/** Whether the window runs a page, whose leave check `leaveAll` runs. */
	get running(): boolean {
		return this.#running().length > 0;
	}

	/** Whether a page the window runs asked before it was left since its document loaded. */
	get confirmsLeaving(): boolean {
		return this.#running().some((page) => page.confirmsLeaving);
	}

	/**
	 * Runs the leave check of every page the window runs, as before Desktop quits, the window closes,
	 * or the window shows another Session or version: a page that asks before it is left stays as it
	 * is, and the others unload, the Peek's page ending the Peek. An unloaded page loads again shortly
	 * where the layout shows it, unless the window leaves first. Resolves the contents whose pages ask.
	 */
	async leaveAll(): Promise<string[]> {
		const asking: string[] = [];
		const checks = [...this.#pages.keys()].map(async (contentId) => {
			if (await this.unload(contentId)) this.#leftAll.add(contentId);
			else asking.push(contentId);
		});
		const peek = this.#peek;
		const peekPage = peek?.page;
		if (peek !== null && peekPage !== null && peekPage !== undefined) {
			const leaving = peekPage.unload().then((left) => {
				if (!left) asking.push(peekPage.contentId);
				else this.#endPeek(peek, 'closed');
			});
			checks.push(leaving);
		}
		await Promise.all(checks);
		return asking;
	}

	/** Loads the pages `leaveAll` unloaded again at once, as the window stays after all. */
	keepAll(): void {
		for (const contentId of this.#leftAll) this.reload(contentId);
		this.#leftAll.clear();
	}

	/**
	 * Lets Agents use the pages, or no longer: then every page's debug connection closes, its
	 * programs' connections with it and its token void, and none opens until they may again.
	 */
	allowAgentPages(allowed: boolean): void {
		this.#agentPages = allowed;
		if (allowed) return;
		for (const page of this.#running()) page.closeDebugConnection();
	}

	/**
	 * Lets `registrar` name the window's Peek pages from now on, or nothing for null: a Peek opens its
	 * page only once the Server named it.
	 */
	followPeeks(registrar: PeekRegistrar | null): void {
		this.#registrar = registrar;
	}

	/**
	 * Opens the ports on remote machines that the pages' debug connections need through `open` from
	 * now on, or none for null.
	 */
	followPorts(open: DesktopWebPageHost['machinePort'] | null): void {
		this.#openPort = open;
	}

	/**
	 * Clears the logins a named profile kept on every machine, as the Server deletes it once no page
	 * uses it.
	 */
	async clearProfile(profileId: string): Promise<void> {
		const sessionName = this.#sessionName;
		if (sessionName === null) throw new Error('No Session holds the pages.');
		const profile = { kind: 'named', profileId } as const;
		await discardProfilePartitions(sessionName, profile, this.#openPartitions());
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
	 * Tells `listener` whether the window holds a page or a Peek now, then each change of that, which
	 * the page host runs for; null stops telling.
	 */
	followDemand(listener: ((demanded: boolean) => void) | null): void {
		this.#demandListener = listener;
		listener?.(this.#demanded);
	}

	/**
	 * Tells `listener` the remote machines of the window's pages and its Peek now, then each change of
	 * them, for which the page host runs their fronts; null stops telling.
	 */
	followMachines(listener: ((machines: readonly string[]) => void) | null): void {
		this.#machinesListener = listener;
		listener?.(this.#machines);
	}

	/**
	 * Routes the pages of remote machine `machine` as the page host says, or as none for null, when
	 * the page host left: they load only through a front of a connected machine.
	 */
	routeMachine(machine: string, route: DesktopWebPageRoute | null): void {
		if (route === null) this.#routes.delete(machine);
		else this.#routes.set(machine, route);
		for (const page of this.#running()) if (page.machine === machine) page.route(route);
	}

	/** The Server ended the Peek's page, as it does when the page host leaves. */
	endPeek(): void {
		if (this.#peek !== null) this.#endPeek(this.#peek, 'closed');
	}

	/**
	 * Sends `listener` what the page host reports of every content of the catalog now, then each
	 * change of it; null stops the reports.
	 */
	followReports(listener: PageReports | null): void {
		this.#reportListener = listener;
		this.#reported.clear();
		for (const contentId of this.#catalog.keys()) this.#report(contentId);
		const peekPage = this.#peek?.page;
		if (peekPage !== undefined && peekPage !== null) this.#report(peekPage.contentId);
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
				this.#returnKeyboard();
				return;
			case 'desktop-web-page-download-cancel-requested': {
				const download = this.#downloads.get(message.downloadId);
				if (download?.item.getState() === 'progressing') download.item.cancel();
				return;
			}
			case 'desktop-web-page-download-dismissed':
				for (const page of this.#running()) page.dismissDownload(message.downloadId);
				return;
			case 'desktop-web-page-download-reveal-requested': {
				const download = this.#downloads.get(message.downloadId);
				if (download?.item.getState() === 'completed') shell.showItemInFolder(download.path);
				return;
			}
			case 'desktop-web-peek-open-requested':
				this.#openPeek(message);
				return;
			case 'desktop-web-peek-close-requested':
				this.#closePeek(message.peekId, message.leave);
				return;
			case 'desktop-web-profile-clear-requested':
				this.#clearLogins(message);
				return;
			case 'desktop-web-pages-leave-requested': {
				const { leaveId } = message;
				this.leaveAll().then(
					(contentIds) => this.#send({ contentIds, leaveId, type: 'desktop-web-pages-left' }),
					() => this.#send({ contentIds: [], leaveId, type: 'desktop-web-pages-left' }),
				);
				return;
			}
			case 'desktop-web-pages-stay-requested':
				this.keepAll();
				return;
			case 'desktop-web-page-pick-requested': {
				const page = this.#page(message.contentId);
				if (page === undefined) {
					this.#send({
						contentId: message.contentId,
						picked: null,
						type: 'desktop-web-page-pick-ended',
					});
				} else {
					page.pick();
				}
				return;
			}
			case 'desktop-web-page-reference-requested':
				// Every request is answered, as the document waits for it before it sends the reference.
				this.#send({
					element:
						this.#page(message.contentId)?.reference(message.pickId, message.presentationId) ??
						null,
					referenceId: message.referenceId,
					type: 'desktop-web-page-reference',
				});
				return;
			default:
				this.#receiveForPage(message);
		}
	}

	#receiveForPage(
		message: Extract<DesktopWebPagesRendererMessage, { readonly contentId: string }>,
	): void {
		const page = this.#page(message.contentId);
		if (page === undefined) {
			// The menu that changes a page's profile gives the keyboard back when the page already ended.
			const unloaded = this.#unloaded.get(message.contentId);
			if (unloaded !== undefined && message.type === 'desktop-web-page-focus-requested') {
				unloaded.keyboard = 'asked';
			}
			return;
		}
		switch (message.type) {
			case 'desktop-web-page-focus-requested':
				this.#giveKeyboard(page, 'asked');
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
			case 'desktop-web-page-pick-cancelled':
				page.endPick();
				return;
		}
	}

	#catalogChanged(entries: readonly DesktopWebPageEntry[]): void {
		this.#catalog = new Map(entries.map((entry) => [entry.contentId, entry]));
		this.#adoptPeek();
		for (const [contentId, page] of this.#pages) {
			const entry = this.#catalog.get(contentId);
			if (entry !== undefined && page.serves(entry)) continue;
			// A machine or profile change is a new page instance, opened again at the address it had.
			const address = page.address;
			if (this.#holdsKeyboard(page)) this.#keyboardAwaited = { claim: 'had', contentId };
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
			if (this.#reportable(contentId)) continue;
			this.#reported.delete(contentId);
			this.#reportListener?.forget(contentId);
		}
		this.#clearTemporaryPartitions();
		this.#layout();
		for (const contentId of this.#catalog.keys()) this.#report(contentId);
		this.#demandChanged();
	}

	/** Places every page the layout shows, opening it first, hides the rest, and stacks them in order. */
	#layout(): void {
		if (this.#window.isDestroyed()) return;
		const zoom = this.#window.webContents.getZoomFactor();
		const stack: DesktopWebPage[] = [];
		for (const slot of this.#slots) {
			const page = this.#shownPage(slot.contentId);
			if (page === null) continue;
			const bounds = windowBounds(slot.bounds, zoom);
			const { covered, picture } = slot;
			const cornerRadius = Math.round(slot.cornerRadius * zoom);
			const popupBounds = windowBounds(popupArea(slot), zoom);
			page.place({ bounds, cornerRadius, covered, picture, popupBounds });
			stack.push(page);
		}
		for (const page of this.#running()) {
			if (!stack.includes(page)) page.place(null);
		}
		this.#stack = stack;
		this.#restack();
		const awaited = this.#keyboardAwaited;
		this.#keyboardAwaited = null;
		const page = stack.find((shown) => shown.contentId === awaited?.contentId);
		if (awaited !== null && page !== undefined) this.#giveKeyboard(page, awaited.claim);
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

	/** The page a slot shows: one that runs, else its content's, which opens now. */
	#shownPage(contentId: string): DesktopWebPage | null {
		const running = this.#page(contentId);
		if (running !== undefined) return running;
		const entry = this.#catalog.get(contentId);
		if (entry === undefined || this.#unloaded.has(contentId)) return null;
		return this.#open(entry);
	}

	/** The page of content `contentId`: a page of the layout, or the Peek's. */
	#page(contentId: string): DesktopWebPage | undefined {
		const peekPage = this.#peek?.page;
		return this.#pages.get(contentId) ?? (peekPage?.contentId === contentId ? peekPage : undefined);
	}

	/** Every page that runs: the layout's, then the Peek's. */
	#running(): DesktopWebPage[] {
		const peekPage = this.#peek?.page;
		const pages = [...this.#pages.values()];
		return peekPage === undefined || peekPage === null ? pages : [...pages, peekPage];
	}

	#open(entry: DesktopWebPageEntry): DesktopWebPage | null {
		const sessionName = this.#sessionName;
		if (sessionName === null || this.#clearing.has(loginsKey(entry.profile))) return null;
		const url = this.#reopenAt.get(entry.contentId) ?? entry.url;
		const page = this.#create(sessionName, entry, url, false);
		this.#reopenAt.delete(entry.contentId);
		this.#pages.set(entry.contentId, page);
		return page;
	}

	#create(
		sessionName: string,
		entry: DesktopWebPageEntry,
		url: string | undefined,
		peek: boolean,
	): DesktopWebPage {
		const page = new DesktopWebPage(this.#window, this.#host, sessionName, entry, url, peek);
		if (entry.profile.kind === 'temporary') this.#temporaryPartitions.add(page.partition);
		page.route(this.#routes.get(entry.machine) ?? null);
		return page;
	}

	#close(page: DesktopWebPage): void {
		page.close();
		if (this.#pages.get(page.contentId) === page) this.#pages.delete(page.contentId);
		this.#stack = this.#stack.filter((shown) => shown !== page);
		if (this.#keyboardAtBlur === page) this.#keyboardAtBlur = null;
		if (this.#keyboard === page) this.#returnKeyboard();
		this.#report(page.contentId);
	}

	#closeAll(): void {
		if (this.#peek !== null) this.#endPeek(this.#peek, 'closed');
		// The pages leave with the catalog, so none of them reports as not loaded.
		this.#catalog = new Map();
		for (const contentId of this.#reported.keys()) this.#reportListener?.forget(contentId);
		this.#reported.clear();
		// A map deleted from while it is iterated still visits every remaining entry.
		for (const page of this.#pages.values()) this.#close(page);
		for (const contentId of this.#unloaded.keys()) this.#holdUnloaded(contentId, null);
		this.#reopenAt.clear();
		this.#clearTemporaryPartitions();
		this.#demandChanged();
	}

	/**
	 * Keeps content `contentId` unloaded for a while after its page `page` unloaded, or lets the
	 * layout load it again for null. `keyboard` is the claim the page left.
	 */
	#holdUnloaded(
		contentId: string,
		page: DesktopWebPage | null,
		keyboard: KeyboardClaim | null = null,
	): void {
		const held = this.#unloaded.get(contentId);
		if (held !== undefined) this.#releaseUnloaded(contentId, held);
		if (page === null) return;
		const timer = setTimeout(() => {
			const unloaded = this.#unloaded.get(contentId);
			if (unloaded?.timer !== timer) return;
			this.#releaseUnloaded(contentId, unloaded);
			this.#layout();
		}, UNLOADED_MILLISECONDS);
		this.#unloaded.set(contentId, { keyboard, page, timer });
	}

	/** Lets the layout load content `contentId` again, with the claim its last page left. */
	#releaseUnloaded(contentId: string, unloaded: UnloadedPage): void {
		clearTimeout(unloaded.timer);
		this.#unloaded.delete(contentId);
		if (unloaded.keyboard !== null) {
			this.#keyboardAwaited = { claim: unloaded.keyboard, contentId };
		}
	}

	/**
	 * Opens the window's Peek, which replaces the one before without its leave check, as the document
	 * checks first: the Server names its page, which opens then.
	 */
	#openPeek(request: PeekRequest): void {
		if (this.#peek !== null) this.#endPeek(this.#peek, 'closed');
		const registrar = this.#registrar;
		if (registrar === null || this.#sessionName === null) {
			this.#send({ peekId: request.peekId, reason: 'refused', type: 'desktop-web-peek-ended' });
			return;
		}
		const peek: Peek = { leaving: false, page: null, peekId: request.peekId, registrar, request };
		this.#peek = peek;
		// The page host starts for the Peek before it is asked to register it.
		this.#demandChanged();
		const { clientId, machine, opener, profile, url } = request;
		registrar.register({ clientId, machine, opener, profile, url }).then(
			(named) => this.#peekNamed(peek, named),
			() => this.#peekNamed(peek, null),
		);
	}

	/** The Server named the Peek's page, or named none: the page opens while the Peek is open. */
	#peekNamed(
		peek: Peek,
		named: { readonly contentId: string; readonly profile: DesktopWebPageProfile } | null,
	): void {
		const sessionName = this.#sessionName;
		if (named !== null && (this.#peek !== peek || sessionName === null)) {
			// The Peek closed while the Server named its page, which never opens.
			peek.registrar.end(named.contentId);
		}
		if (this.#peek !== peek) return;
		if (named === null || sessionName === null) {
			this.#endPeek(peek, 'refused');
			return;
		}
		const { machine, url } = peek.request;
		const entry = { contentId: named.contentId, machine, profile: named.profile, url };
		peek.page = this.#create(sessionName, entry, url, true);
		this.#send({
			contentId: named.contentId,
			peekId: peek.peekId,
			type: 'desktop-web-peek-opened',
		});
		// The layout may have taken the page in while the Server named it.
		this.#adoptPeek();
		this.#layout();
		this.#report(named.contentId);
	}

	/**
	 * Moves the Peek's page into the layout once the catalog lists it: the same instance shows there,
	 * without loading again. An entry the instance cannot serve ends the Peek.
	 */
	#adoptPeek(): void {
		const peek = this.#peek;
		const page = peek?.page ?? null;
		const entry = page === null ? undefined : this.#catalog.get(page.contentId);
		if (peek === null || page === null || entry === undefined) return;
		if (!page.serves(entry)) {
			this.#endPeek(peek, 'closed');
			return;
		}
		this.#pages.set(entry.contentId, page);
		page.adopted();
		this.#endPeek(peek, 'adopted');
	}

	/**
	 * Closes the Peek `peekId` with its page's leave check, unless the person chose to leave it: a
	 * page that asks before it is left keeps the Peek open.
	 */
	#closePeek(peekId: number, leave: boolean): void {
		const peek = this.#peek;
		if (peek === null || peek.peekId !== peekId) return;
		const page = peek.page;
		if (page === null || leave) {
			this.#endPeek(peek, 'closed');
			return;
		}
		if (peek.leaving) return;
		peek.leaving = true;
		page.unload().then(
			(left) => {
				peek.leaving = false;
				if (this.#peek !== peek) return;
				if (left) this.#endPeek(peek, 'closed');
				else this.#send({ peekId, type: 'desktop-web-peek-confirms-leaving' });
			},
			() => {
				peek.leaving = false;
			},
		);
	}

	/** Ends the Peek `peek`, its page with it unless that entered the layout. */
	#endPeek(peek: Peek, reason: 'adopted' | 'closed' | 'refused'): void {
		if (this.#peek !== peek) return;
		this.#peek = null;
		const page = peek.page;
		if (page !== null && reason !== 'adopted') {
			this.#close(page);
			peek.registrar.end(page.contentId);
			this.#clearTemporaryPartitions();
		}
		this.#send({ peekId: peek.peekId, reason, type: 'desktop-web-peek-ended' });
		this.#demandChanged();
	}

	#demandChanged(): void {
		this.#machinesChanged();
		const demanded = this.#catalog.size > 0 || this.#peek !== null;
		if (demanded === this.#demanded) return;
		this.#demanded = demanded;
		this.#demandListener?.(demanded);
	}

	/** Tells the page host the remote machines of the catalog's contents and the Peek, if they changed. */
	#machinesChanged(): void {
		const machines = new Set([...this.#catalog.values()].map((entry) => entry.machine));
		if (this.#peek !== null) machines.add(this.#peek.request.machine);
		machines.delete('local');
		const sorted = [...machines].sort();
		if (
			sorted.length === this.#machines.length &&
			sorted.every((machine, index) => machine === this.#machines[index])
		) {
			return;
		}
		this.#machines = sorted;
		this.#machinesListener?.(sorted);
	}

	/** Whether the page host reports content `contentId`: a content of the catalog, or the Peek's. */
	#reportable(contentId: string): boolean {
		return this.#catalog.has(contentId) || this.#peek?.page?.contentId === contentId;
	}

	/** The partitions of the pages that run. */
	#openPartitions(): string[] {
		return this.#running().map((page) => page.partition);
	}

	/**
	 * Clears a profile's logins on every machine, after the leave check of the pages that use it
	 * unless the person chose to leave them, and loads those pages again at their addresses. When a
	 * page asks before it is left, nothing is cleared: it stays, and the others load again.
	 */
	#clearLogins({ clearId, leave, profile }: ClearRequest): void {
		const answer = (outcome: ClearOutcome): void => {
			this.#send({ clearId, outcome, type: 'desktop-web-profile-cleared' });
		};
		const sessionName = this.#sessionName;
		const key = loginsKey(profile);
		if (sessionName === null || this.#clearing.has(key)) {
			answer({ kind: 'failed' });
			return;
		}
		this.#clearing.add(key);
		const using = this.#running().filter((page) => loginsKey(page.profile) === key);
		const partitions = this.#openPartitions();
		const reopen: (() => void)[] = [];
		const clear = async (): Promise<ClearOutcome> => {
			const left = leave
				? using.map(() => true)
				: await Promise.all(using.map((page) => page.unload()));
			const kept = using.filter((_page, index) => left[index] !== true);
			for (const page of using) if (!kept.includes(page)) reopen.push(this.#closeToReopen(page));
			if (kept.length > 0) {
				return { contentIds: kept.map((page) => page.contentId), kind: 'confirms-leaving' };
			}
			await clearProfilePartitions(sessionName, profile, partitions);
			return { kind: 'cleared' };
		};
		clear()
			.catch((): ClearOutcome => ({ kind: 'failed' }))
			.then((outcome) => {
				this.#clearing.delete(key);
				for (const open of reopen) open();
				this.#layout();
				answer(outcome);
			});
	}

	/**
	 * Closes `page` to load it again at its address when what this returns runs: as its content's
	 * page where the layout shows it, or as the Peek's while the Peek stays open.
	 */
	#closeToReopen(page: DesktopWebPage): () => void {
		const { address, contentId, machine, profile } = page;
		const sessionName = this.#sessionName;
		const peek = this.#peek;
		const peeked = peek !== null && peek.page === page;
		this.#close(page);
		return () => {
			if (sessionName === null || this.#sessionName !== sessionName) return;
			if (peeked) {
				if (this.#peek !== peek || peek.page !== page) return;
				const url = address ?? peek.request.url;
				peek.page = this.#create(sessionName, { contentId, machine, profile, url }, url, true);
				this.#report(contentId);
				return;
			}
			if (address !== undefined && this.#catalog.has(contentId) && !this.#pages.has(contentId)) {
				this.#reopenAt.set(contentId, address);
			}
		};
	}

	/** What the page host reports of content `contentId`: one without a page is not loaded. */
	#hostReport(contentId: string): PageHostReport {
		return (
			this.#page(contentId)?.hostReport() ?? {
				confirmsLeaving: false,
				contentId,
				debugConnection: false,
				peek: false,
				shows: null,
				state: { kind: 'placed' },
			}
		);
	}

	/** Tells the page host's listener what changed of content `contentId`, if anything did. */
	#report(contentId: string): void {
		const listener = this.#reportListener;
		if (listener === null || !this.#reportable(contentId)) return;
		const report = this.#hostReport(contentId);
		const text = JSON.stringify(report);
		if (this.#reported.get(contentId) === text) return;
		this.#reported.set(contentId, text);
		listener.report(report);
	}

	/** A Temporary instance keeps nothing once no content of the catalog and no page uses it. */
	#clearTemporaryPartitions(): void {
		const sessionName = this.#sessionName;
		const used = new Set(this.#running().map((page) => page.partition));
		for (const entry of this.#catalog.values()) {
			if (sessionName !== null && entry.profile.kind === 'temporary') {
				used.add(pagePartition(sessionName, entry.profile, entry.machine));
			}
		}
		for (const partition of this.#temporaryPartitions) {
			if (used.has(partition)) continue;
			clearPartition(partition).catch(() => undefined);
			this.#temporaryPartitions.delete(partition);
		}
	}

	/** Whether `page` has the keyboard, or gets it once the window is activated again. */
	#holdsKeyboard(page: DesktopWebPage): boolean {
		if (this.#window.isDestroyed()) return false;
		return (this.#window.isFocused() ? this.#keyboard : this.#keyboardAtBlur) === page;
	}

	/**
	 * Gives `page` the keyboard. Focusing a page brings its window to the front, so a window the
	 * person left gives it the keyboard once they return. The document takes back what it asked for
	 * once something else in it has the focus, which Chromium gives a control when a page ends: a page
	 * that had the keyboard gets it by itself.
	 */
	#giveKeyboard(page: DesktopWebPage, claim: KeyboardClaim): void {
		if (this.#window.isFocused()) {
			this.#focusRequested = claim === 'asked';
			page.focus();
			this.#focusRequested = false;
		} else {
			this.#keyboardAtBlur = page;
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
		// The Peek is its document's, which the next one never shows.
		if (this.#peek !== null) this.#endPeek(this.#peek, 'closed');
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
