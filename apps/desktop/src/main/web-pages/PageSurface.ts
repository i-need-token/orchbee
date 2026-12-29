import type { EventEmitter } from 'node:events';

import {
	DESKTOP_WEB_PAGE_DIALOG_TEXT_LENGTH,
	type DesktopWebPagesMainMessage,
	type DesktopWebPagesRendererMessage,
} from '@orchbee/desktop-client-protocol';
import {
	webContents,
	WebContentsView,
	type BrowserWindow,
	type BrowserWindowConstructorOptions,
	type ContextMenuParams,
	type DownloadItem,
	type HandlerDetails,
	type Input,
	type InputEvent,
	type MouseInputEvent,
	type NativeImage,
	type Rectangle,
	type Session,
	type WebContents,
	type WebPreferences,
	type WindowOpenHandlerResponse,
} from 'electron';

import { z } from 'zod';

import type { DesktopDiagnosticRecorder } from '../diagnostics';
import { guardFiles } from './guardFiles';
import { isFileAddress, keptFileAddress, mayShowFile, showsFile } from './page-files';
import {
	acceptCertificate,
	acceptsCertificate,
	answerForPage,
	type DesktopWebPageGrant,
} from './page-partitions';
import { mayNavigate } from './mayNavigate';
import { nameEmptyError } from './nameEmptyError';
import { wellFormed } from './page-operations';
import { PageOwnNavigation } from './PageOwnNavigation';

type PageState = Extract<DesktopWebPagesMainMessage, { type: 'desktop-web-page-state' }>;
/** What a page or its popup shows instead of itself. */
export type PageSurfaceCard = NonNullable<PageState['card']>;
type PageNavigation = Extract<
	DesktopWebPagesRendererMessage,
	{ type: 'desktop-web-page-navigation-requested' }
>['navigation'];

/**
 * A JavaScript dialog a page shows: an alert, a confirm or a prompt, which only a frame Electron left
 * its own `prompt` reaches, what it says, and the site of the frame that asks, none for one without.
 */
export interface PageDialog {
	readonly kind: 'alert' | 'confirm' | 'prompt';
	readonly message: string;
	readonly origin: string | null;
}

/** What a surface needs of the page it belongs to. */
export interface PageSurfaceOwner {
	readonly partition: string;
	/**
	 * Whether the page reaches the network only through its machine's proxy, as a page of a remote
	 * machine does: WebRTC then sends nothing outside the proxy either.
	 */
	readonly proxied: boolean;
	readonly recordEvent: DesktopDiagnosticRecorder;
	/** Whether the person sees the surface, which asking them anything needs. */
	shows(surface: PageSurface): boolean;
	/** A number for one question of the surface, unique within its page, which an answer names. */
	nextPromptId(): number;
	/** The surface took the keyboard. */
	focused(surface: PageSurface): void;
	/** Whether `input` is a key the document keeps, which the surface then never sees. */
	keyPressed(input: Input): boolean;
	/** The person pressed a key or a button in the surface. */
	pressed(): void;
	/** The surface's page asks for a new page beside it, at an address the Workbench keeps. */
	newPageRequested(url: string, background: boolean): void;
	/**
	 * The surface's page asks for a window at a size of its own, at `url`: what makes it as the page's
	 * popup from the contents Chromium made for it, keeping the two connected, or null to refuse it.
	 */
	popupRequested(
		opener: PageSurface,
		url: string,
	): ((guest: WebContents | undefined) => WebContents) | null;
	/** The person right-clicked in the surface, or asked for its menu by the keys, as `params` say. */
	menuRequested(surface: PageSurface, params: ContextMenuParams): void;
	/** The surface's page left its document, which takes what that document asked with it. */
	navigationStarted(surface: PageSurface): void;
	askPermission(
		surface: PageSurface,
		grants: readonly DesktopWebPageGrant[],
		origin: string,
		answer: (granted: boolean) => void,
	): void;
	allows(grant: DesktopWebPageGrant, origin: string): boolean;
	downloadStarted(item: DownloadItem, path: string): void;
	found(activeMatch: number, matches: number): void;
	/** The surface's page shows `dialog` and waits until `answer` closes it, once: accepted or not. */
	dialogOpened(surface: PageSurface, dialog: PageDialog, answer: (accept: boolean) => void): void;
	/** Chromium withdrew the surface's dialogs, as a navigation or its end does. */
	dialogsWithdrawn(surface: PageSurface): void;
	/**
	 * The surface's page asks before it is left, so it stayed at a navigation: `leaving` gives what
	 * goes there past the page's leave check, or null for one nobody can name.
	 */
	stayed(surface: PageSurface, leaving: Promise<(() => void) | null>): void;
	/** Something the document shows of the surface changed, its card among it. */
	changed(surface: PageSurface): void;
	/**
	 * The surface's contents ended without `close`: its page closed itself, or Electron ended a popup
	 * with its opener. `hadKeyboard` says whether it had the keyboard then.
	 */
	ended(surface: PageSurface, hadKeyboard: boolean): void;
}

/** The input that begins a press. */
const PRESSES = new Set<InputEvent['type']>(['gestureTap', 'keyDown', 'mouseDown', 'rawKeyDown']);

/** Chrome's zoom steps, in percent. */
const ZOOM_STEPS = [25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400, 500];
/** Chromium's `net::ERR_ABORTED`: another navigation, or a download, replaced the load. */
const ERR_ABORTED = -3;
/** How long a page the person chose to leave may take to run its leave check, which then passes. */
const LEAVE_MILLISECONDS = 5_000;
const TITLE_CODE_POINTS = 512;
const SHOWN_URL_BYTES = 2 * 1024 * 1024;
const WORKBENCH_URL = /^https?:\/\/[!"$-.0->@-~][!-~]*$/u;
const WORKBENCH_URL_BYTES = 8 * 1024;
const ORIGIN = /^https?:\/\/[!-~]+$/u;
const ORIGIN_BYTES = 1024;
/** What Electron says of a JavaScript dialog it asks for. */
const DialogRequestSchema = z.object({
	dialogType: z.enum(['alert', 'confirm', 'prompt']),
	frame: z.unknown(),
	messageText: z.string(),
});

/** The first `DESKTOP_WEB_PAGE_DIALOG_TEXT_LENGTH` code units of a dialog's message, whole characters. */
function dialogText(text: string): string {
	return wellFormed(text.slice(0, DESKTOP_WEB_PAGE_DIALOG_TEXT_LENGTH)).replace(/\uFFFD$/u, '');
}

const FrameSchema = z.object({ origin: z.string() });

/** The site of the frame that asks, none for one without, or one gone already, whose getter throws. */
function frameOrigin(frame: unknown): string | null {
	try {
		const parsed = FrameSchema.safeParse(frame);
		if (!parsed.success) return null;
		const { origin } = parsed.data;
		return ORIGIN.test(origin) && origin.length <= ORIGIN_BYTES ? origin : null;
	} catch {
		return null;
	}
}

/**
 * A page's settings: sandboxed and context-isolated, with no Node, no `<webview>` and no spellchecker,
 * never taking the keyboard by navigating. A popup's contents get them as Electron's overrides, over
 * what its page's script asked for.
 */
const SURFACE_PREFERENCES: WebPreferences = {
	allowRunningInsecureContent: false,
	contextIsolation: true,
	focusOnNavigation: false,
	navigateOnDragDrop: false,
	nodeIntegration: false,
	nodeIntegrationInSubFrames: false,
	sandbox: true,
	spellcheck: false,
	webSecurity: true,
	webviewTag: false,
};

/** The address the Workbench keeps for a web content that shows `address`, when it keeps one. */
function workbenchAddress(address: string): string | undefined {
	if (isFileAddress(address)) return keptFileAddress(address);
	return WORKBENCH_URL.test(address) && address.length <= WORKBENCH_URL_BYTES ? address : undefined;
}

/** The address the document shows for a page at `address`, when there is one. */
function shownUrl(address: string): string | null {
	if (isFileAddress(address)) return keptFileAddress(address) ?? null;
	return /^https?:\/\/[!-~]+$/u.test(address) && address.length <= SHOWN_URL_BYTES ? address : null;
}

/**
 * Whether what the person does has Chromium download the link they are at, as Alt with a click or
 * Enter does. Chromium then reads a file's address past everything that checks one, so on Windows a
 * file's page could have it ask a network share, which hands whoever owns that the person's sign-in.
 */
function downloadsLink(input: Input | MouseInputEvent): boolean {
	if (process.platform !== 'win32') return false;
	return 'key' in input
		? input.alt && input.key === 'Enter'
		: input.button === 'left' && input.modifiers?.includes('alt') === true;
}

/** A page's title in one line, as the Workbench bounds a web content's title. */
function shownTitle(title: string): string {
	return [...title.replaceAll(/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/gu, ' ')]
		.slice(0, TITLE_CODE_POINTS)
		.join('');
}

function originOf(address: string): string | null {
	try {
		const { origin, protocol } = new URL(address);
		return protocol === 'http:' || protocol === 'https:' ? origin : null;
	} catch {
		return null;
	}
}

function hostOf(address: string): string | null {
	try {
		return new URL(address).host;
	} catch {
		return null;
	}
}

/** Chromium's name for a failure, without its `net::` prefix. */
function netError(description: string, fallback: string): string {
	const name = description.replace(/^net::/u, '');
	return /^ERR_[A-Z0-9_]{1,60}$/u.test(name) ? name : fallback;
}

function sameBounds(left: Rectangle | null, right: Rectangle): boolean {
	return (
		left !== null &&
		left.x === right.x &&
		left.y === right.y &&
		left.width === right.width &&
		left.height === right.height
	);
}

/**
 * The contents Chromium made for a window a page opened, which Electron passes with the window's
 * options without declaring it; none for a window Electron would load itself.
 */
function guestOf(options: BrowserWindowConstructorOptions): WebContents | undefined {
	const candidate: unknown = Reflect.get(options, 'webContents');
	if (typeof candidate !== 'object' || candidate === null || !('id' in candidate)) return undefined;
	const { id } = candidate;
	if (typeof id !== 'number') return undefined;
	const guest = webContents.fromId(id);
	return guest === candidate ? guest : undefined;
}

/**
 * One web contents of a page in a view over the window's document: the page's own, or a popup it
 * opened. Each is contained alike: sandboxed and context-isolated, without a preload or any bridge
 * into Orchbee, kept to the web, refusing what only the person may allow until they do, and never
 * taking the keyboard by navigating.
 */
export class PageSurface {
	readonly #window: BrowserWindow;
	readonly #owner: PageSurfaceOwner;
	readonly #view: WebContentsView;
	readonly #contents: WebContents;
	#release: (() => void) | null;
	#bounds: Rectangle | null = null;
	#cornerRadius = 0;
	/** The bounds Chromium laid the view out at, which it does only while the view shows. */
	#laidOut: Rectangle | null = null;
	#card: PageSurfaceCard | null = null;
	/** The card the page's machine holds over whatever the page shows meanwhile. */
	#held: PageSurfaceCard | null = null;
	#focused = false;
	#ended = false;
	#throttled = true;
	/** The page process was ended to reload a page that stopped answering, which is no crash. */
	#restarting = false;
	/** The last address the page had that the Workbench keeps, which outlives its contents. */
	#address: string | undefined;
	/** The address Orchbee opens, until its document replaces the page's or the load ends without one. */
	#opening: { readonly url: string } | null = null;
	/** The navigation Orchbee asked for last, until it starts or the page refuses it. */
	#requested: PageNavigation | null = null;
	readonly #own: PageOwnNavigation;
	/** Until when the page's leave check passes unasked, as the person chose to leave the page. */
	#leavesUntil = 0;
	#certificate: {
		readonly error: string;
		readonly fingerprint: string;
		readonly host: string;
		readonly promptId: number;
		readonly url: string;
	} | null = null;
	#authentication: {
		readonly answer: (username?: string, password?: string) => void;
		readonly promptId: number;
	} | null = null;

	/**
	 * Shows contents of the page's own in its partition's `session`, or a popup's `guest` contents,
	 * which Chromium made in the session of the page that opened it.
	 */
	constructor(
		window: BrowserWindow,
		owner: PageSurfaceOwner,
		source: { readonly guest: WebContents } | { readonly session: Session },
	) {
		this.#window = window;
		this.#owner = owner;
		this.#view =
			'guest' in source
				? new WebContentsView({ webContents: source.guest })
				: new WebContentsView({
						webPreferences: { ...SURFACE_PREFERENCES, session: source.session },
					});
		this.#contents = this.#view.webContents;
		this.#own = new PageOwnNavigation(this.#contents);
		// UDP outside the proxy would leave from this computer: WebRTC goes through the proxy or not at
		// all.
		if (owner.proxied) this.#contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
		this.#view.setVisible(false);
		window.contentView.addChildView(this.#view);
		this.#release = answerForPage(this.#contents, {
			allows: (grant, origin) => owner.allows(grant, origin),
			askPermission: (grants, origin, answer) => owner.askPermission(this, grants, origin, answer),
			downloadStarted: (item, path) => owner.downloadStarted(item, path),
			shown: () => owner.shows(this),
		});
		this.#follow();
	}

	get view(): WebContentsView {
		return this.#view;
	}

	get contents(): WebContents {
		return this.#contents;
	}

	get card(): PageSurfaceCard | null {
		return this.#held ?? this.#card;
	}

	/** Whether the surface has the keyboard. */
	get focused(): boolean {
		return this.#focused;
	}

	/** Whether the surface's contents ended, closed by Orchbee or by its page. */
	get ended(): boolean {
		return this.#ended;
	}

	/** The address the page has, or had last once it ended, when it is one the Workbench keeps. */
	get address(): string | undefined {
		return this.#live ? workbenchAddress(this.#contents.getURL()) : this.#address;
	}

	/** The address the page opens or else shows, the last it had once it ended. */
	get shownUrl(): string | null {
		if (!this.#live) return this.#address ?? null;
		return shownUrl(this.#opening?.url ?? this.#contents.getURL());
	}

	get title(): string {
		return this.#live && shownUrl(this.#contents.getURL()) !== null
			? shownTitle(this.#contents.getTitle())
			: '';
	}

	/** The site the page is at, which a blank page a site opened shares with that site. */
	get origin(): string | null {
		if (!this.#live) return null;
		const { origin } = this.#contents.mainFrame;
		return ORIGIN.test(origin) && origin.length <= ORIGIN_BYTES ? origin : null;
	}

	/** Whether the page shows a file of its machine. */
	get #showsFile(): boolean {
		return this.#live && showsFile(this.#contents.mainFrame);
	}

	/**
	 * The address of a page that a link of this one to `url` may open beside it, when the Workbench
	 * keeps one: another file's only from the page of a file.
	 */
	linked(url: string): string | undefined {
		if (isFileAddress(url) && !(this.#showsFile && mayShowFile(url))) return undefined;
		return workbenchAddress(url);
	}

	get loading(): boolean {
		return this.#live && this.#contents.isLoading();
	}

	get canGoBack(): boolean {
		return this.#live && this.#contents.navigationHistory.canGoBack();
	}

	get canGoForward(): boolean {
		return this.#live && this.#contents.navigationHistory.canGoForward();
	}

	get zoomPercent(): number {
		const factor = this.#live ? this.#contents.getZoomFactor() : 1;
		return Math.min(500, Math.max(25, Math.round(factor * 100)));
	}

	get #live(): boolean {
		return !this.#ended && !this.#contents.isDestroyed();
	}

	/** Places the surface at `bounds`, in device-independent pixels of the window, with round corners. */
	setBounds(bounds: Rectangle, cornerRadius: number): void {
		if (this.#ended) return;
		if (this.#cornerRadius !== cornerRadius) {
			this.#cornerRadius = cornerRadius;
			this.#view.setBorderRadius(cornerRadius);
		}
		if (sameBounds(this.#bounds, bounds)) return;
		this.#view.setBounds(bounds);
		this.#bounds = bounds;
		if (this.#view.getVisible()) this.#laidOut = bounds;
	}

	get visible(): boolean {
		return !this.#ended && this.#view.getVisible();
	}

	setVisible(visible: boolean): void {
		if (this.#ended || this.#view.getVisible() === visible) return;
		this.#view.setVisible(visible);
		if (visible) this.#laidOut = this.#bounds;
	}

	/** Lets Chromium slow the page while it hides, or keeps it running as a page that shows. */
	setBackgroundThrottling(allowed: boolean): void {
		if (!this.#live || this.#throttled === allowed) return;
		this.#throttled = allowed;
		this.#contents.setBackgroundThrottling(allowed);
	}

	open(url: string): void {
		if (!this.#live) return;
		const opening = { url };
		this.#opening = opening;
		this.#requested = { kind: 'open', url };
		this.#setCard(null);
		const ended = (): void => {
			// A load that fails shows its card through `did-fail-load`; one another replaced needs none.
			if (this.#opening === opening) this.#openingEnded();
		};
		if (!isFileAddress(url)) {
			this.#contents.loadURL(url).then(ended, ended);
			return;
		}
		const { proxied, recordEvent } = this.#owner;
		void guardFiles(this.#contents.session, !proxied, recordEvent).then(() => {
			if (this.#live && this.#opening === opening) this.#contents.loadURL(url).then(ended, ended);
		});
	}

	/** The page shows the address it is at again, rather than one it opened. */
	#openingEnded(): void {
		if (this.#opening === null) return;
		this.#opening = null;
		this.#owner.changed(this);
	}

	navigate(navigation: PageNavigation): void {
		if (!this.#live) return;
		const history = this.#contents.navigationHistory;
		switch (navigation.kind) {
			case 'open':
				this.open(navigation.url);
				return;
			case 'back':
				if (!history.canGoBack()) return;
				this.#requested = navigation;
				history.goBack();
				return;
			case 'forward':
				if (!history.canGoForward()) return;
				this.#requested = navigation;
				history.goForward();
				return;
			case 'reload':
				// Electron's way out of a page that stopped answering: end its process, then reload it
				// once it is gone, as a reload the ending process receives is lost with it.
				if (this.#card?.kind === 'unresponsive' && !this.#restarting) {
					this.#restarting = true;
					this.#contents.forcefullyCrashRenderer();
					return;
				}
				this.#requested = navigation;
				this.#contents.reload();
				return;
			case 'stop':
				this.#contents.stop();
				return;
		}
	}

	focus(): void {
		if (this.#live) this.#contents.focus();
	}

	capture(): Promise<NativeImage> {
		// A view placed while it hides shows for this moment, which lays it out and draws nothing.
		if (!this.visible && this.#bounds !== null && !sameBounds(this.#laidOut, this.#bounds)) {
			this.setVisible(true);
			this.setVisible(false);
		}
		return this.#contents.capturePage();
	}

	zoom(change: 'in' | 'out' | 'reset'): void {
		if (!this.#live) return;
		const percent = Math.round(this.#contents.getZoomFactor() * 100);
		let step: number | undefined = 100;
		if (change === 'in') step = ZOOM_STEPS.find((candidate) => candidate > percent);
		if (change === 'out') step = ZOOM_STEPS.filter((candidate) => candidate < percent).at(-1);
		if (step === undefined) return;
		this.#contents.setZoomFactor(step / 100);
		this.#owner.changed(this);
	}

	find(text: string, forward: boolean, next: boolean, matchCase: boolean): void {
		// Electron's `findNext` starts a new find, the opposite of what its name says.
		if (this.#live) this.#contents.findInPage(text, { findNext: !next, forward, matchCase });
	}

	endFind(): void {
		if (this.#live) this.#contents.stopFindInPage('keepSelection');
	}

	toggleDevTools(): void {
		if (!this.#live) return;
		if (this.#contents.isDevToolsOpened()) this.#contents.closeDevTools();
		else this.#contents.openDevTools({ mode: 'detach' });
	}

	/** Shows what stands at `x`, `y` of the surface in DevTools. */
	inspect(x: number, y: number): void {
		if (!this.#live) return;
		if (!this.#contents.isDevToolsOpened()) this.#contents.openDevTools({ mode: 'detach' });
		this.#contents.inspectElement(x, y);
	}

	/** Accepts the certificate question `promptId` when it is this surface's, and loads its address again. */
	acceptCertificate(promptId: number): boolean {
		const certificate = this.#certificate;
		if (certificate === null || certificate.promptId !== promptId) return false;
		acceptCertificate(
			this.#owner.partition,
			certificate.host,
			certificate.fingerprint,
			certificate.error,
		);
		this.#certificate = null;
		this.open(certificate.url);
		return true;
	}

	/** Answers the sign-in question `promptId` when it is this surface's. */
	answerAuthentication(
		promptId: number,
		credentials: { readonly password: string; readonly username: string } | null,
	): boolean {
		const authentication = this.#authentication;
		if (authentication === null || authentication.promptId !== promptId) return false;
		this.#authentication = null;
		this.#setCard(null);
		if (credentials === null) authentication.answer();
		else authentication.answer(credentials.username, credentials.password);
		return true;
	}

	/** Shows `card` instead of the surface, or the surface again for null. */
	showCard(card: PageSurfaceCard | null): void {
		this.#setCard(card);
	}

	/**
	 * Holds the card of the page's machine, `card`, over the surface and over any card of its own,
	 * which neither the page's navigations nor its failures replace, until a hold of null lets go.
	 */
	hold(card: Extract<PageSurfaceCard, { readonly kind: `machine-${string}` }> | null): void {
		if (this.#held?.kind === card?.kind) return;
		this.#held = card;
		this.#owner.changed(this);
	}

	/** Ends the surface: what it asked is refused, its view leaves the window, and its contents close. */
	close(): void {
		if (this.#ended) return;
		this.#end();
		if (!this.#contents.isDestroyed()) this.#contents.close();
	}

	#end(): void {
		this.#ended = true;
		this.#focused = false;
		this.#authentication?.answer();
		this.#authentication = null;
		this.#certificate = null;
		this.#release?.();
		this.#release = null;
		if (!this.#window.isDestroyed()) this.#window.contentView.removeChildView(this.#view);
	}

	/** What starts the navigation the page refused, `requested` or its own, again past its leave check. */
	async #leaving(requested: PageNavigation | null): Promise<(() => void) | null> {
		const go = requested === null ? await this.#own.refused() : () => this.navigate(requested);
		if (go === null) return null;
		return () => {
			this.#leavesUntil = Date.now() + LEAVE_MILLISECONDS;
			go();
		};
	}

	#setCard(card: PageSurfaceCard | null): void {
		this.#card = card;
		this.#owner.changed(this);
	}

	#windowOpen({ disposition, features, url }: HandlerDetails): WindowOpenHandlerResponse {
		// A script that asks for a window at a size of its own, as a sign-in does, gets one over the
		// page that keeps the two connected; a link, or a window without a size, asks for a new page.
		if (disposition === 'new-window' && features.trim() !== '') {
			const make = mayNavigate(url, true, this.#contents.mainFrame)
				? this.#owner.popupRequested(this, url)
				: null;
			if (make === null) return { action: 'deny' };
			return {
				action: 'allow',
				createWindow: (options) => make(guestOf(options)),
				overrideBrowserWindowOptions: { webPreferences: SURFACE_PREFERENCES },
			};
		}
		const address = this.linked(url);
		if (address !== undefined) {
			this.#owner.newPageRequested(address, disposition === 'background-tab');
		}
		return { action: 'deny' };
	}

	/**
	 * Takes the page's JavaScript dialogs from Electron, whose own listener of this internal event
	 * shows them as the system's message boxes over the whole window, so that they show in the page's
	 * place.
	 */
	#takeDialogs(): void {
		const emitter: EventEmitter = this.#contents;
		if (emitter.listenerCount('-run-dialog') === 0) {
			// Electron changed how it asks: its dialogs show as before, which its upgrade should see.
			this.#owner.recordEvent('warning', 'web-page-dialogs-unowned');
			return;
		}
		emitter.removeAllListeners('-run-dialog');
		emitter.removeAllListeners('-cancel-dialogs');
		emitter.on('-run-dialog', (request: unknown, callback: unknown) => {
			if (typeof callback !== 'function') return;
			let answered = false;
			const answer = (accept: boolean): void => {
				if (answered) return;
				answered = true;
				Reflect.apply(callback, undefined, [accept, '']);
			};
			const parsed = DialogRequestSchema.safeParse(request);
			if (!parsed.success || this.#ended) {
				answer(false);
				return;
			}
			const { dialogType, frame, messageText } = parsed.data;
			const dialog: PageDialog = {
				kind: dialogType,
				message: dialogText(messageText),
				origin: frameOrigin(frame),
			};
			this.#owner.dialogOpened(this, dialog, answer);
		});
		emitter.on('-cancel-dialogs', () => this.#owner.dialogsWithdrawn(this));
	}

	#follow(): void {
		const contents = this.#contents;
		this.#takeDialogs();
		contents.on('focus', () => {
			this.#focused = true;
			this.#owner.focused(this);
		});
		contents.on('blur', () => {
			this.#focused = false;
		});
		contents.on('destroyed', () => {
			if (this.#ended) return;
			const hadKeyboard = this.#focused;
			this.#end();
			this.#owner.ended(this, hadKeyboard);
		});
		contents.on('before-input-event', (event, input) => {
			if (input.type !== 'keyDown' || input.isComposing) return;
			if (this.#owner.keyPressed(input) || (downloadsLink(input) && this.#showsFile)) {
				event.preventDefault();
			}
		});
		contents.on('before-mouse-event', (event, input) => {
			if (downloadsLink(input) && this.#showsFile) event.preventDefault();
		});
		contents.on('input-event', (_event, input) => {
			if (PRESSES.has(input.type)) this.#owner.pressed();
		});
		contents.on('context-menu', (_event, params) => this.#owner.menuRequested(this, params));
		contents.setWindowOpenHandler((details) => this.#windowOpen(details));
		contents.on('will-frame-navigate', (details) => {
			if (!mayNavigate(details.url, details.isMainFrame, details.initiator)) {
				details.preventDefault();
			}
		});
		// The frames whose navigation began at a file: only that may answer with another file, as a
		// folder does with its own address and a slash. A site's answer leads nowhere but to the web.
		const atFiles = new Set<number>();
		contents.on('will-redirect', (details) => {
			const { frame, isMainFrame, url } = details;
			if (frame !== null && atFiles.has(frame.frameTreeNodeId) && mayShowFile(url)) return;
			if (!mayNavigate(url, isMainFrame, null)) details.preventDefault();
		});
		contents.on('did-start-navigation', (details) => {
			if (details.isMainFrame) atFiles.clear();
			const node = details.frame?.frameTreeNodeId;
			if (node !== undefined && isFileAddress(details.url)) atFiles.add(node);
			else if (node !== undefined) atFiles.delete(node);
			if (!details.isMainFrame) return;
			this.#requested = null;
			if (details.isSameDocument) return;
			// A page that leaves takes what it asked with it, as Chrome's prompts go with a navigation.
			this.#authentication?.answer();
			this.#authentication = null;
			this.#certificate = null;
			this.#owner.navigationStarted(this);
			this.#setCard(null);
		});
		contents.on('did-fail-load', (_event, errorCode, errorDescription, _url, isMainFrame) => {
			if (!isMainFrame || errorCode === ERR_ABORTED || this.#card?.kind === 'certificate') return;
			this.#setCard({ error: netError(errorDescription, 'ERR_FAILED'), kind: 'load-failed' });
		});
		contents.on('certificate-error', (event, url, error, certificate, answer, isMainFrame) => {
			const host = hostOf(url);
			if (
				host !== null &&
				acceptsCertificate(this.#owner.partition, host, certificate.fingerprint, error)
			) {
				event.preventDefault();
				answer(true);
				return;
			}
			answer(false);
			const origin = originOf(url);
			if (!isMainFrame || host === null || origin === null) return;
			const promptId = this.#owner.nextPromptId();
			this.#certificate = { error, fingerprint: certificate.fingerprint, host, promptId, url };
			this.#setCard({
				error: netError(error, 'ERR_CERT_INVALID'),
				kind: 'certificate',
				origin,
				promptId,
			});
		});
		contents.on('login', (event, details, authInfo, answer) => {
			event.preventDefault();
			const origin = originOf(details.url);
			// A proxy's question is never the site's, and one question waits at a time.
			if (authInfo.isProxy || this.#authentication !== null || origin === null) {
				answer();
				return;
			}
			const promptId = this.#owner.nextPromptId();
			this.#authentication = { answer, promptId };
			this.#setCard({
				kind: 'authentication',
				origin,
				promptId,
				takesKeyboard: this.#focused,
			});
		});
		contents.on('select-client-certificate', (event, _url, _certificates, answer) => {
			event.preventDefault();
			// Electron reads null as no certificate, which its types leave out, and fails on no argument.
			Reflect.apply(answer, undefined, [null]);
		});
		contents.on('select-bluetooth-device', (event, _devices, answer) => {
			event.preventDefault();
			answer('');
		});
		contents.on('render-process-gone', (_event, details) => {
			if (this.#ended) return;
			if (this.#restarting) {
				this.#restarting = false;
				this.#contents.reload();
				return;
			}
			this.#owner.recordEvent('warning', 'web-page-gone', { reason: details.reason });
			this.#setCard({ kind: 'crashed' });
		});
		contents.on('unresponsive', () => this.#setCard({ kind: 'unresponsive' }));
		contents.on('responsive', () => {
			if (this.#card?.kind === 'unresponsive') this.#setCard(null);
		});
		contents.on('zoom-changed', (_event, direction) => this.zoom(direction));
		contents.on('found-in-page', (_event, result) => {
			this.#owner.found(result.activeMatchOrdinal, result.matches);
		});
		const navigated = (): void => {
			this.#address = workbenchAddress(contents.getURL()) ?? this.#address;
			this.#owner.changed(this);
		};
		const changed = (): void => this.#owner.changed(this);
		contents.on('will-prevent-unload', (event) => {
			if (Date.now() < this.#leavesUntil) {
				event.preventDefault();
				return;
			}
			const requested = this.#requested;
			this.#requested = null;
			this.#openingEnded();
			this.#owner.stayed(this, this.#leaving(requested));
		});
		contents.on('did-navigate', (_event, _url, status) => {
			if (status >= 400) nameEmptyError(contents);
			this.#leavesUntil = 0;
			this.#opening = null;
			// Chromium hides the view of a document that loads while the page hides, which draws nothing
			// until a page that is to keep running says so again.
			if (!this.#throttled) contents.setBackgroundThrottling(false);
			navigated();
		});
		contents.on('did-navigate-in-page', (_event, _url, isMainFrame) => {
			if (isMainFrame) navigated();
		});
		contents.on('did-start-loading', changed);
		contents.on('did-stop-loading', changed);
		contents.on('page-title-updated', changed);
	}
}
