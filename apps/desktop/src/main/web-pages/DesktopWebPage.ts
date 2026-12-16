import { basename } from 'node:path';

import type {
	DesktopWebPagesMainMessage,
	DesktopWebPagesRendererMessage,
} from '@orchbee/desktop-client-protocol';
import {
	WebContentsView,
	type BrowserWindow,
	type DownloadItem,
	type Input,
	type Rectangle,
	type WebContents,
} from 'electron';

import type { DesktopDiagnosticRecorder } from '../diagnostics';
import {
	acceptCertificate,
	acceptsCertificate,
	answerForPage,
	pagePartition,
	pageSession,
	type DesktopWebPageGrant,
	type DesktopWebPagePermission,
	type DesktopWebPageProfile,
} from './page-partitions';

type PageState = Extract<DesktopWebPagesMainMessage, { type: 'desktop-web-page-state' }>;
type PageCard = NonNullable<PageState['card']>;
type PageDownload = PageState['downloads'][number];
type PageNavigation = Extract<
	DesktopWebPagesRendererMessage,
	{ type: 'desktop-web-page-navigation-requested' }
>['navigation'];

/** One web content of the Session as the document's catalog lists it. */
export interface DesktopWebPageEntry {
	readonly contentId: string;
	readonly machine: string;
	readonly profile: DesktopWebPageProfile;
	readonly url?: string | undefined;
}

/** What a page needs of the window's pages. */
export interface DesktopWebPageHost {
	readonly recordEvent: DesktopDiagnosticRecorder;
	/** Sends one message to the document, when one is attached. */
	send(message: DesktopWebPagesMainMessage): void;
	/** The page took the keyboard. */
	focused(page: DesktopWebPage): void;
	/** Whether `input` is one of the document's keys, which the page then never sees. */
	keyPressed(page: DesktopWebPage, input: Input): boolean;
	/** The page started or stopped taking input. */
	inputChanged(page: DesktopWebPage): void;
	/** Names a download of the page, which the document's requests about it name. */
	downloadStarted(item: DownloadItem, path: string): number;
}

/** Chrome's zoom steps, in percent. */
const ZOOM_STEPS = [25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400, 500];
/** How long Main waits for a still of a covered page, and then for the document to show it. */
const STILL_CAPTURE_MILLISECONDS = 3_000;
const STILL_SHOWN_MILLISECONDS = 2_000;
/** How often a running download's progress reaches the document at most. */
const DOWNLOAD_REPORT_MILLISECONDS = 250;
const KEPT_DOWNLOADS = 8;
const PENDING_PERMISSIONS = 16;
/** How many new pages a page may ask for at once, and how soon it may ask for one more. */
const OPEN_BURST = 5;
const OPEN_REFILL_MILLISECONDS = 2_000;
/** Chromium's `net::ERR_ABORTED`: another navigation, or a download, replaced the load. */
const ERR_ABORTED = -3;
const TITLE_CODE_POINTS = 512;
const SHOWN_URL_BYTES = 2 * 1024 * 1024;
const WORKBENCH_URL = /^https?:\/\/[!"$-.0->@-~][!-~]*$/u;
const WORKBENCH_URL_BYTES = 8 * 1024;

/** The address a page shows, when it is one the document can show. */
function shownUrl(address: string): string | null {
	return /^https?:\/\/[!-~]+$/u.test(address) && address.length <= SHOWN_URL_BYTES ? address : null;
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

/**
 * Where a page and its frames may go: the web, a blank document, and what the page made itself;
 * never this computer's files, Chromium's or DevTools' own pages, or another program through its
 * protocol.
 */
function mayNavigate(address: string, mainFrame: boolean): boolean {
	let url: URL;
	try {
		url = new URL(address);
	} catch {
		return false;
	}
	switch (url.protocol) {
		case 'http:':
		case 'https:':
		case 'blob:':
			return true;
		case 'about:':
			return url.href === 'about:blank' || url.href === 'about:srcdoc';
		case 'data:':
			return !mainFrame;
		default:
			return false;
	}
}

function sameProfile(left: DesktopWebPageProfile, right: DesktopWebPageProfile): boolean {
	switch (left.kind) {
		case 'default':
			return right.kind === 'default';
		case 'named':
			return right.kind === 'named' && right.profileId === left.profileId;
		case 'temporary':
			return right.kind === 'temporary' && right.temporaryId === left.temporaryId;
	}
}

function permissionOf(grants: readonly DesktopWebPageGrant[]): DesktopWebPagePermission | null {
	if (grants.length === 2 && grants.includes('camera') && grants.includes('microphone')) {
		return 'camera-microphone';
	}
	return grants.length === 1 ? (grants[0] ?? null) : null;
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

function withTimeout<Value>(promise: Promise<Value>, milliseconds: number): Promise<Value> {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error('timed out')), milliseconds);
		promise.then(
			(value) => {
				clearTimeout(timer);
				resolve(value);
			},
			(error: unknown) => {
				clearTimeout(timer);
				reject(error instanceof Error ? error : new Error('failed'));
			},
		);
	});
}

interface PermissionPrompt {
	readonly answer: (granted: boolean) => void;
	readonly grants: readonly DesktopWebPageGrant[];
	readonly origin: string;
	readonly permission: DesktopWebPagePermission;
}

/** The still of a covered page: being captured and shown, or shown while the page hides. */
interface PageStill {
	readonly id: number;
	shown: boolean;
	timer: NodeJS.Timeout | undefined;
}

/** A finished download's state as the document reads it. */
function finishedState(state: 'cancelled' | 'completed' | 'interrupted'): PageDownload['state'] {
	if (state === 'interrupted') return 'failed';
	return state;
}

interface PageDownloadRecord {
	readonly downloadId: number;
	readonly fileName: string;
	readonly item: DownloadItem;
	reported: number;
	state: PageDownload['state'];
}

/**
 * One page instance of a web content: a `WebContentsView` over the window's document in its own
 * partition, sandboxed and context-isolated, without a preload or any bridge into Orchbee. It shows
 * only while the document places it, has started loading, and shows no card instead; covered by the
 * document, it hands the document a still and hides once the document shows it. It never takes the
 * keyboard by itself on navigation. A machine or profile change is a new instance, so the person's
 * answers and accepted certificates hold only for this one.
 */
export class DesktopWebPage {
	readonly contentId: string;
	readonly machine: string;
	readonly partition: string;
	readonly profile: DesktopWebPageProfile;
	readonly #window: BrowserWindow;
	readonly #host: DesktopWebPageHost;
	readonly #view: WebContentsView;
	readonly #contents: WebContents;
	readonly #release: () => void;
	#bounds: Rectangle | null = null;
	#placed = false;
	#covered = false;
	#still: PageStill | null = null;
	#stillIds = 0;
	#started = false;
	#card: PageCard | null = null;
	#closed = false;
	/** The page process was ended to reload a page that stopped answering, which is no crash. */
	#restarting = false;
	#promptIds = 0;
	readonly #prompts = new Map<number, PermissionPrompt>();
	/** The person's answers for this instance, by site and permission. */
	readonly #decisions = new Map<string, boolean>();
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
	readonly #downloads: PageDownloadRecord[] = [];
	#opens = OPEN_BURST;
	#opensRefilled = Date.now();
	#stateTimer: NodeJS.Timeout | undefined;

	constructor(
		window: BrowserWindow,
		host: DesktopWebPageHost,
		sessionName: string,
		entry: DesktopWebPageEntry,
		url: string | undefined,
	) {
		this.contentId = entry.contentId;
		this.machine = entry.machine;
		this.profile = entry.profile;
		this.partition = pagePartition(sessionName, entry.profile, entry.machine);
		this.#window = window;
		this.#host = host;
		this.#view = new WebContentsView({
			webPreferences: {
				allowRunningInsecureContent: false,
				contextIsolation: true,
				focusOnNavigation: false,
				navigateOnDragDrop: false,
				nodeIntegration: false,
				nodeIntegrationInSubFrames: false,
				sandbox: true,
				session: pageSession(this.partition),
				spellcheck: false,
				webSecurity: true,
				webviewTag: false,
			},
		});
		this.#contents = this.#view.webContents;
		this.#view.setVisible(false);
		window.contentView.addChildView(this.#view);
		this.#release = answerForPage(this.#contents, {
			allows: (grant, origin) => this.#decisions.get(`${origin}\n${grant}`) === true,
			askPermission: (grants, origin, answer) => this.#askPermission(grants, origin, answer),
			downloadStarted: (item, path) => this.#downloadStarted(item, path),
			shown: () => this.shown,
		});
		this.#follow();
		if (entry.machine !== 'local') {
			// Until a page reaches the network through its machine, it shows why instead of using this
			// computer's network for it.
			this.#card = { kind: 'machine-unreachable' };
		} else if (url !== undefined) {
			this.#open(url);
		}
		this.#changed();
	}

	/** Whether the person sees the page or its still, which asking them anything needs. */
	get shown(): boolean {
		return this.#placed && this.#started && !this.#closed;
	}

	/** Whether the person can type into the page: it shows and nothing covers it. */
	get takesInput(): boolean {
		return this.shown && !this.#covered && this.#card === null;
	}

	get view(): WebContentsView {
		return this.#view;
	}

	/** The address the page has, when it is one a new instance can open. */
	get address(): string | undefined {
		const address = this.#contents.isDestroyed() ? '' : this.#contents.getURL();
		return WORKBENCH_URL.test(address) && address.length <= WORKBENCH_URL_BYTES
			? address
			: undefined;
	}

	/** Whether `entry` keeps this instance, whose machine and profile cannot change. */
	serves(entry: DesktopWebPageEntry): boolean {
		return entry.machine === this.machine && sameProfile(entry.profile, this.profile);
	}

	/**
	 * Shows the page at `bounds`, in device-independent pixels of the window, or hides it for null; a
	 * covered page swaps itself for a still.
	 */
	place(bounds: Rectangle | null, covered: boolean): void {
		if (this.#closed) return;
		const takesInput = this.takesInput;
		if (bounds === null || bounds.width <= 0 || bounds.height <= 0) {
			this.#placed = false;
			this.#uncover();
		} else {
			if (!sameBounds(this.#bounds, bounds)) {
				this.#view.setBounds(bounds);
				this.#bounds = bounds;
			}
			this.#placed = true;
			if (covered && !this.#covered) this.#cover();
			else if (!covered && this.#covered) this.#uncover();
		}
		this.#apply();
		if (takesInput !== this.takesInput) this.#host.inputChanged(this);
	}

	/** The document shows still `stillId`, so the page hides under it. */
	stillShown(stillId: number): void {
		const still = this.#still;
		if (still === null || still.id !== stillId || still.shown) return;
		clearTimeout(still.timer);
		still.shown = true;
		this.#apply();
	}

	focus(): void {
		if (this.takesInput) this.#contents.focus();
	}

	navigate(navigation: PageNavigation): void {
		if (this.#closed || this.machine !== 'local') return;
		const history = this.#contents.navigationHistory;
		switch (navigation.kind) {
			case 'open':
				this.#open(navigation.url);
				return;
			case 'back':
				if (history.canGoBack()) history.goBack();
				return;
			case 'forward':
				if (history.canGoForward()) history.goForward();
				return;
			case 'reload':
				// Electron's way out of a page that stopped answering: end its process, then reload.
				if (this.#card?.kind === 'unresponsive') {
					this.#restarting = true;
					this.#contents.forcefullyCrashRenderer();
				}
				this.#contents.reload();
				return;
			case 'stop':
				this.#contents.stop();
				return;
		}
	}

	zoom(change: 'in' | 'out' | 'reset'): void {
		if (this.#closed) return;
		const percent = Math.round(this.#contents.getZoomFactor() * 100);
		let step: number | undefined = 100;
		if (change === 'in') step = ZOOM_STEPS.find((candidate) => candidate > percent);
		if (change === 'out') step = ZOOM_STEPS.filter((candidate) => candidate < percent).at(-1);
		if (step === undefined) return;
		this.#contents.setZoomFactor(step / 100);
		this.#changed();
	}

	find(text: string, forward: boolean, next: boolean, matchCase: boolean): void {
		// Electron's `findNext` starts a new find, the opposite of what its name says.
		if (!this.#closed) this.#contents.findInPage(text, { findNext: !next, forward, matchCase });
	}

	endFind(): void {
		if (!this.#closed) this.#contents.stopFindInPage('keepSelection');
	}

	toggleDevTools(): void {
		if (this.#closed) return;
		if (this.#contents.isDevToolsOpened()) this.#contents.closeDevTools();
		else this.#contents.openDevTools({ mode: 'detach' });
	}

	answerPermission(promptId: number, allow: boolean): void {
		const prompt = this.#prompts.get(promptId);
		if (prompt === undefined) return;
		this.#prompts.delete(promptId);
		for (const grant of prompt.grants) this.#decisions.set(`${prompt.origin}\n${grant}`, allow);
		prompt.answer(allow);
		this.#changed();
	}

	acceptCertificate(promptId: number): void {
		const certificate = this.#certificate;
		if (certificate === null || certificate.promptId !== promptId) return;
		acceptCertificate(this.partition, certificate.host, certificate.fingerprint, certificate.error);
		this.#certificate = null;
		this.#open(certificate.url);
	}

	answerAuthentication(
		promptId: number,
		credentials: { readonly password: string; readonly username: string } | null,
	): void {
		const authentication = this.#authentication;
		if (authentication === null || authentication.promptId !== promptId) return;
		this.#authentication = null;
		this.#setCard(null);
		if (credentials === null) authentication.answer();
		else authentication.answer(credentials.username, credentials.password);
	}

	/** Sends the page's state now, as a document that just attached needs it. */
	report(): void {
		clearTimeout(this.#stateTimer);
		this.#stateTimer = undefined;
		if (!this.#closed) this.#host.send(this.#state());
	}

	/** Ends the page instance: what it asked is refused, and its process goes. */
	close(): void {
		if (this.#closed) return;
		this.#closed = true;
		clearTimeout(this.#stateTimer);
		clearTimeout(this.#still?.timer);
		for (const prompt of this.#prompts.values()) prompt.answer(false);
		this.#prompts.clear();
		this.#authentication?.answer();
		this.#authentication = null;
		this.#release();
		if (!this.#window.isDestroyed()) this.#window.contentView.removeChildView(this.#view);
		if (!this.#contents.isDestroyed()) this.#contents.close();
	}

	#open(url: string): void {
		this.#started = true;
		this.#setCard(null);
		this.#contents.loadURL(url).catch(() => {
			// A load that fails shows its card through `did-fail-load`; one another replaced needs none.
		});
	}

	#cover(): void {
		this.#covered = true;
		if (!this.#view.getVisible()) return;
		this.#stillIds += 1;
		const still: PageStill = { id: this.#stillIds, shown: false, timer: undefined };
		this.#still = still;
		const hide = (): void => this.stillShown(still.id);
		withTimeout(this.#contents.capturePage(), STILL_CAPTURE_MILLISECONDS).then(
			(image) => {
				if (this.#still !== still || this.#closed) return;
				if (image.isEmpty()) {
					hide();
					return;
				}
				const png = image.toPNG();
				this.#host.send({
					contentId: this.contentId,
					image: new Uint8Array(png.buffer, png.byteOffset, png.byteLength),
					stillId: still.id,
					type: 'desktop-web-page-still',
				});
				// A document that never says it shows the still still gets its menu over the page.
				still.timer = setTimeout(hide, STILL_SHOWN_MILLISECONDS);
			},
			() => {
				if (this.#still === still) hide();
			},
		);
	}

	#uncover(): void {
		this.#covered = false;
		const still = this.#still;
		if (still === null) return;
		this.#still = null;
		clearTimeout(still.timer);
		this.#apply();
		this.#host.send({
			contentId: this.contentId,
			image: null,
			stillId: still.id,
			type: 'desktop-web-page-still',
		});
	}

	#apply(): void {
		const visible =
			this.shown && this.#card === null && (!this.#covered || this.#still?.shown === false);
		if (this.#view.getVisible() !== visible) this.#view.setVisible(visible);
	}

	#setCard(card: PageCard | null): void {
		const takesInput = this.takesInput;
		this.#card = card;
		this.#apply();
		this.#changed();
		if (takesInput !== this.takesInput) this.#host.inputChanged(this);
	}

	#askPermission(
		grants: readonly DesktopWebPageGrant[],
		origin: string,
		answer: (granted: boolean) => void,
	): void {
		// Nothing is asked for a page the person does not see, so none takes a camera unnoticed.
		if (!this.shown) {
			answer(false);
			return;
		}
		const open = grants.filter((grant) => !this.#decisions.has(`${origin}\n${grant}`));
		if (grants.some((grant) => this.#decisions.get(`${origin}\n${grant}`) === false)) {
			answer(false);
			return;
		}
		const permission = permissionOf(open);
		if (open.length === 0 || permission === null || this.#prompts.size >= PENDING_PERMISSIONS) {
			answer(open.length === 0);
			return;
		}
		this.#promptIds += 1;
		this.#prompts.set(this.#promptIds, { answer, grants: open, origin, permission });
		this.#changed();
	}

	#downloadStarted(item: DownloadItem, path: string): void {
		const record: PageDownloadRecord = {
			downloadId: this.#host.downloadStarted(item, path),
			fileName: basename(path),
			item,
			reported: Date.now(),
			state: 'progressing',
		};
		this.#downloads.push(record);
		const finished = this.#downloads.findIndex((download) => download.state !== 'progressing');
		if (this.#downloads.length > KEPT_DOWNLOADS) this.#downloads.splice(Math.max(finished, 0), 1);
		item.on('updated', () => {
			const now = Date.now();
			if (now - record.reported < DOWNLOAD_REPORT_MILLISECONDS) return;
			record.reported = now;
			this.#changed();
		});
		item.once('done', (_event, state) => {
			record.state = finishedState(state);
			this.#changed();
		});
		this.#changed();
	}

	#mayOpen(): boolean {
		const now = Date.now();
		const refills = Math.floor((now - this.#opensRefilled) / OPEN_REFILL_MILLISECONDS);
		if (refills > 0) {
			this.#opens = Math.min(OPEN_BURST, this.#opens + refills);
			this.#opensRefilled += refills * OPEN_REFILL_MILLISECONDS;
		}
		if (this.#opens === 0) return false;
		this.#opens -= 1;
		return true;
	}

	#follow(): void {
		const contents = this.#contents;
		contents.on('focus', () => this.#host.focused(this));
		contents.on('before-input-event', (event, input) => {
			if (input.type !== 'keyDown' || input.isComposing) return;
			if (this.#host.keyPressed(this, input)) event.preventDefault();
		});
		contents.setWindowOpenHandler(({ disposition, url }) => {
			// A page asks for a new page beside it, which only the document can place; a page the person
			// does not see asks for none, and none asks for many.
			if (
				WORKBENCH_URL.test(url) &&
				url.length <= WORKBENCH_URL_BYTES &&
				this.shown &&
				this.#mayOpen()
			) {
				this.#host.send({
					background: disposition === 'background-tab',
					contentId: this.contentId,
					type: 'desktop-web-page-open-requested',
					url,
				});
			}
			return { action: 'deny' };
		});
		contents.on('will-frame-navigate', (details) => {
			if (!mayNavigate(details.url, details.isMainFrame)) details.preventDefault();
		});
		contents.on('will-redirect', (details) => {
			if (!mayNavigate(details.url, details.isMainFrame)) details.preventDefault();
		});
		contents.on('did-start-navigation', (details) => {
			if (!details.isMainFrame || details.isSameDocument) return;
			this.#started = true;
			// A page that leaves takes what it asked with it, as Chrome's prompts go with a navigation.
			for (const prompt of this.#prompts.values()) prompt.answer(false);
			this.#prompts.clear();
			this.#authentication?.answer();
			this.#authentication = null;
			this.#certificate = null;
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
				acceptsCertificate(this.partition, host, certificate.fingerprint, error)
			) {
				event.preventDefault();
				answer(true);
				return;
			}
			answer(false);
			const origin = originOf(url);
			if (!isMainFrame || host === null || origin === null) return;
			this.#promptIds += 1;
			this.#certificate = {
				error,
				fingerprint: certificate.fingerprint,
				host,
				promptId: this.#promptIds,
				url,
			};
			this.#setCard({
				error: netError(error, 'ERR_CERT_INVALID'),
				kind: 'certificate',
				origin,
				promptId: this.#promptIds,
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
			this.#promptIds += 1;
			this.#authentication = { answer, promptId: this.#promptIds };
			this.#setCard({ kind: 'authentication', origin, promptId: this.#promptIds });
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
			if (this.#closed) return;
			if (this.#restarting) {
				this.#restarting = false;
				return;
			}
			this.#host.recordEvent('warning', 'web-page-gone', { reason: details.reason });
			this.#setCard({ kind: 'crashed' });
		});
		contents.on('unresponsive', () => this.#setCard({ kind: 'unresponsive' }));
		contents.on('responsive', () => {
			if (this.#card?.kind === 'unresponsive') this.#setCard(null);
		});
		contents.on('zoom-changed', (_event, direction) => this.zoom(direction));
		contents.on('found-in-page', (_event, result) => {
			this.#host.send({
				activeMatch: result.activeMatchOrdinal,
				contentId: this.contentId,
				matches: result.matches,
				type: 'desktop-web-page-found',
			});
		});
		const changed = (): void => this.#changed();
		contents.on('did-navigate', changed);
		contents.on('did-navigate-in-page', changed);
		contents.on('did-start-loading', changed);
		contents.on('did-stop-loading', changed);
		contents.on('page-title-updated', changed);
	}

	#changed(): void {
		if (this.#closed || this.#stateTimer !== undefined) return;
		this.#stateTimer = setTimeout(() => this.report(), 0);
	}

	#state(): PageState {
		const contents = this.#contents;
		const live = !contents.isDestroyed();
		const url = live ? shownUrl(contents.getURL()) : null;
		return {
			canGoBack: live && contents.navigationHistory.canGoBack(),
			canGoForward: live && contents.navigationHistory.canGoForward(),
			card: this.#card,
			contentId: this.contentId,
			downloads: this.#downloads.map((download) => {
				const total = download.item.getTotalBytes();
				return {
					downloadId: download.downloadId,
					fileName: download.fileName,
					receivedBytes: download.item.getReceivedBytes(),
					state: download.state,
					totalBytes: total > 0 ? total : null,
				};
			}),
			loading: live && contents.isLoading(),
			permissionPrompts: [...this.#prompts].map(([promptId, prompt]) => ({
				origin: prompt.origin,
				permission: prompt.permission,
				promptId,
			})),
			title: live && url !== null ? shownTitle(contents.getTitle()) : '',
			type: 'desktop-web-page-state',
			url,
			zoomPercent: Math.min(
				500,
				Math.max(25, Math.round((live ? contents.getZoomFactor() : 1) * 100)),
			),
		};
	}
}
