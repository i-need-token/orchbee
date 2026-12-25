import { basename } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import type {
	DesktopWebPagesMainMessage,
	DesktopWebPagesRendererMessage,
} from '@orchbee/desktop-client-protocol';
import type {
	BrowserWindow,
	ContextMenuParams,
	DownloadItem,
	Input,
	NativeImage,
	Rectangle,
	WebContents,
	WebContentsView,
} from 'electron';

import type { DesktopDiagnosticRecorder } from '../diagnostics';
import {
	answerOf,
	type PageDialogNote,
	type PageHostReport,
	type PageOperation,
	type PageOperationAnswer,
	type PageOperator,
} from './page-operations';
import {
	pagePartition,
	pageSession,
	type DesktopWebPageGrant,
	type DesktopWebPagePermission,
	type DesktopWebPageProfile,
} from './page-partitions';
import { isLoopbackAddress } from './isLoopbackAddress';
import type { PageMenuAddresses } from './pageMenuRows';
import { routePartition } from './routePartition';
import { PageOperations } from './PageOperations';
import type { MachinePort } from './PageRelay';
import { PageSurface, type PageDialog, type PageSurfaceOwner } from './PageSurface';

type PageState = Extract<DesktopWebPagesMainMessage, { type: 'desktop-web-page-state' }>;
type PageDownload = PageState['downloads'][number];
type StillImage = NonNullable<
	Extract<DesktopWebPagesMainMessage, { type: 'desktop-web-page-still' }>['image']
>;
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

/**
 * How a page of a remote machine reaches the network, as the page host says: the loopback front its
 * partition names as its proxy, while one runs, and whether the machine is connected, or connected
 * with an Orchbee too old for pages.
 */
export interface DesktopWebPageRoute {
	readonly proxy: string | null;
	readonly state: 'online' | 'too-old' | 'unreachable';
}

/**
 * Where a page shows, in device-independent pixels of the window: its place, and its popup's below
 * the header the document draws over that place.
 */
export interface DesktopWebPagePlace {
	readonly bounds: Rectangle;
	/** How round the corners of the page and its popups are. */
	readonly cornerRadius: number;
	/** Whether the document covers it. */
	readonly covered: boolean;
	/** Whether the document, covering it, shows it small as a picture that follows it. */
	readonly picture: boolean;
	readonly popupBounds: Rectangle;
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
	/** The person pressed a key or a button in the page. */
	pressed(page: DesktopWebPage): void;
	/** Opens the menu of a right click in `surface` of the page, whose addresses open as `addresses` say. */
	openMenu(
		surface: PageSurface,
		params: ContextMenuParams,
		addresses: Omit<PageMenuAddresses, 'openInSystemBrowser'>,
	): void;
	/** The page started or stopped taking input. */
	inputChanged(page: DesktopWebPage): void;
	/**
	 * The page's views changed: a popup opened or closed, or the page opened again after it closed
	 * itself. `keyboardLeft` says that one that had the keyboard ended.
	 */
	viewsChanged(page: DesktopWebPage, keyboardLeft: boolean): void;
	/** Names a download of the page, which the document's requests about it name. */
	downloadStarted(item: DownloadItem, path: string): number;
	/**
	 * Opens a port on remote machine `machine` whose connections reach port `near` here, and calls
	 * `ended` once it is gone; null when the machine opens none.
	 */
	machinePort(machine: string, near: number, ended: () => void): Promise<MachinePort | null>;
	/** The page took the keyboard by itself, which goes back where the person had it. */
	keyboardRefused(page: DesktopWebPage): void;
	/** Whether the person was in the page last, which keeps their keyboard while they are elsewhere. */
	hasKeyboard(page: DesktopWebPage): boolean;
	/** A dialog of the page that took the person's keyboard closed, which goes back into the page. */
	keyboardReturned(page: DesktopWebPage): void;
	/** What the page host reports of the page may have changed. */
	reportChanged(page: DesktopWebPage): void;
}

/** How long Main waits for a still of a covered page, and then for the document to show it. */
const STILL_CAPTURE_MILLISECONDS = 3_000;
const STILL_SHOWN_MILLISECONDS = 2_000;
/** How soon a page that gave no still is captured again, and how often one that may have changed. */
const STILL_RETRY_MILLISECONDS = 100;
const STILL_RENEWAL_MILLISECONDS = 1_000;
const PICTURE_JPEG_QUALITY = 90;
/** How often a running download's progress reaches the document at most. */
const DOWNLOAD_REPORT_MILLISECONDS = 250;
const KEPT_DOWNLOADS = 8;
const PENDING_PERMISSIONS = 16;
/** How many new pages and popups a page may ask for at once, and how soon it may ask for one more. */
const OPEN_BURST = 5;
const OPEN_REFILL_MILLISECONDS = 2_000;
/** How many popups a page holds at once, each over the one before. */
const POPUPS = 4;
/** How many JavaScript dialogs of a page and its popups wait for the person at once. */
const DIALOGS = 8;
/** How long a page an operation used keeps running as a page that shows, for the operations after it. */
const OPERATED_MILLISECONDS = 30_000;
/** The size of a page no window showed yet, when the window has none to give. */
const UNSHOWN_WIDTH = 1280;
const UNSHOWN_HEIGHT = 800;

/**
 * A dialog of the page or a popup that waits for the person's answer: a JavaScript one, or the
 * question whether to leave a page that asks before it is left.
 */
interface HeldDialog {
	readonly answer: (accept: boolean) => void;
	readonly kind: 'alert' | 'confirm' | 'leave';
	readonly message: string;
	readonly origin: string | null;
	readonly surface: PageSurface;
	/** Whether it took the keyboard, as the person was in the page when it opened. */
	readonly takesKeyboard: boolean;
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

/** The bytes of `buffer` as a message carries them. */
function bytesOf(buffer: Buffer): Uint8Array {
	return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
}

/**
 * A capture as a picture the document shows small: half as wide, which costs Main, through which the
 * terminals' output passes, a fraction of the whole one's exact PNG each time it is renewed.
 */
function pictureOf(image: NativeImage): NativeImage {
	return image.resize({ quality: 'good', width: Math.ceil(image.getSize().width / 2) });
}

/** A finished download's state as the document reads it. */
function finishedState(state: 'cancelled' | 'completed' | 'interrupted'): PageDownload['state'] {
	if (state === 'interrupted') return 'failed';
	return state;
}

interface PermissionPrompt {
	readonly answer: (granted: boolean) => void;
	readonly grants: readonly DesktopWebPageGrant[];
	readonly origin: string;
	readonly permission: DesktopWebPagePermission;
	readonly surface: PageSurface;
}

/** The still of a covered page or popup, the same one for as long as something covers the page. */
interface PageStill {
	/** Whether Main still captures the page for it, while the page keeps drawing. */
	followed: boolean;
	readonly id: number;
	/** What the last one sent was made of, by which a picture that shows the same is left out. */
	last: Buffer | null;
	/** Whether the page hides: the document shows the still, or the person saw no page there before. */
	shown: boolean;
	timer: NodeJS.Timeout | undefined;
}

interface PageDownloadRecord {
	readonly downloadId: number;
	readonly fileName: string;
	readonly item: DownloadItem;
	reported: number;
	state: PageDownload['state'];
}

/** A window the page, or one of its popups, opened at a size of its own. */
interface PagePopup {
	readonly opener: PageSurface;
	readonly popupId: number;
	readonly surface: PageSurface;
}

/**
 * One page instance of a web content: its own surface over the window's document, in its own
 * partition, and the popups it opened, each over the one before. The page shows only while the
 * document places it, has started loading, and shows no card instead; covered by the document, it
 * hands the document a still and hides once the document shows it. It never takes the keyboard by
 * itself on navigation. A machine or profile change is a new instance, so the person's answers and
 * accepted certificates hold only for this one.
 *
 * A popup shows over the page's place below the document's header, as Chrome shows a sign-in window
 * over its page, and the page keeps running beneath it, connected to it as its opener, until the
 * popup closes itself or the person closes it; then the one beneath shows again.
 *
 * A page of a remote machine reaches the network only through that machine's front, which its
 * partition names as its proxy before it loads anything. While the machine is not connected, or its
 * partition does not name the front yet, the page shows the machine's card instead of itself, its
 * popups and its debug connection close, and what was in flight is not sent again; once it connects,
 * the page loads its address anew.
 */
export class DesktopWebPage {
	readonly contentId: string;
	readonly machine: string;
	readonly partition: string;
	readonly profile: DesktopWebPageProfile;
	readonly #window: BrowserWindow;
	readonly #host: DesktopWebPageHost;
	readonly #owner: PageSurfaceOwner;
	#surface: PageSurface;
	#popups: readonly PagePopup[] = [];
	#popupIds = 0;
	#place: DesktopWebPagePlace | null = null;
	#placed = false;
	#covered = false;
	#still: PageStill | null = null;
	#stillIds = 0;
	#started = false;
	#closed = false;
	#tookInput = false;
	#promptIds = 0;
	readonly #prompts = new Map<number, PermissionPrompt>();
	/** The person's answers for this instance, by site and permission. */
	readonly #decisions = new Map<string, boolean>();
	readonly #downloads: PageDownloadRecord[] = [];
	#opens = OPEN_BURST;
	#opensRefilled = Date.now();
	#stateTimer: NodeJS.Timeout | undefined;
	readonly #operations: PageOperations;
	/** Operations running, and the time after the last one in which the page still runs unthrottled. */
	#operating = 0;
	#operatedTimer: NodeJS.Timeout | undefined;
	/** The page runs its leave check to unload, so its contents ending shows no card. */
	#leaving = false;
	/** An operation starts the page's process again, which Chromium then gives the keyboard. */
	#refusesKeyboard = false;
	/** Whether the page is the window's Peek page, whose new windows show within the Peek. */
	#peek: boolean;
	#dialogIds = 0;
	readonly #dialogs = new Map<number, HeldDialog>();
	/** Whether the page of a remote machine reaches the network through the machine's front now. */
	#connected = false;
	/** The page host's routings of the page, of which only the latest counts. */
	#routings = 0;
	/** The address the page of a remote machine opens once its machine connects. */
	#waiting: string | undefined;

	constructor(
		window: BrowserWindow,
		host: DesktopWebPageHost,
		sessionName: string,
		entry: DesktopWebPageEntry,
		url: string | undefined,
		peek = false,
	) {
		this.contentId = entry.contentId;
		this.#peek = peek;
		this.machine = entry.machine;
		this.profile = entry.profile;
		this.partition = pagePartition(sessionName, entry.profile, entry.machine);
		this.#window = window;
		this.#host = host;
		this.#owner = this.#surfaceOwner();
		this.#surface = new PageSurface(window, this.#owner, { session: pageSession(this.partition) });
		this.#operations = new PageOperations(
			{
				changed: () => this.#changed(),
				debugConnectionChanged: () => {
					this.#update();
					this.#changed();
				},
				dialogClosed: () => {
					if (this.#dropDialogs(this.#surface)) this.#changed();
				},
				heldDialog: () => this.#heldDialog(),
				machinePort: (machine, near, ended) => host.machinePort(machine, near, ended),
				picked: (picked) => {
					this.#host.send({
						contentId: this.contentId,
						picked,
						type: 'desktop-web-page-pick-ended',
					});
					this.#changed();
				},
				navigate: (target) => {
					const card = this.#surface.card?.kind;
					// Chromium hands the keyboard to a page whose process starts again after it ended.
					if (target.kind === 'reload' && (card === 'crashed' || card === 'unresponsive')) {
						this.#refusesKeyboard = true;
					}
					this.navigate(target.kind === 'url' ? { kind: 'open', url: target.url } : target);
				},
			},
			this.#surface,
		);
		// Only the Peek closes at a click outside it, which a page that asks before it is left must
		// not take: the window needs to know ahead.
		if (peek) this.#operations.foreseeLeaving(true);
		if (entry.machine === 'local') {
			if (url !== undefined) this.#open(url);
		} else {
			// Nothing loads until the page host says the machine's front serves the page.
			this.#waiting = url;
			this.#surface.hold({ kind: 'machine-unreachable' });
		}
		this.#changed();
	}

	/** Whether the person sees the page or its still, which asking them anything needs. */
	get shown(): boolean {
		return this.#placed && this.#started && !this.#closed;
	}

	/** Whether the person can type into what the page shows: nothing covers it, and it shows no card. */
	get takesInput(): boolean {
		return this.shown && !this.#covered && this.#top().card === null;
	}

	/** The page's views bottom to top: its own, then each popup over the one before. */
	get views(): readonly WebContentsView[] {
		return this.#surfaces()
			.filter((surface) => !surface.ended)
			.map((surface) => surface.view);
	}

	/** The address the page has, when it is one a new instance can open. */
	get address(): string | undefined {
		return this.#surface.address;
	}

	/** Whether the page asked before it was left since its document loaded. */
	get confirmsLeaving(): boolean {
		return this.#operations.confirmsLeaving;
	}

	/** Whether the page is the window's Peek page, not a content of the layout. */
	get peek(): boolean {
		return this.#peek;
	}

	/** The Peek's page entered the layout as its content: its new windows open beside it from now. */
	adopted(): void {
		this.#peek = false;
		this.#operations.foreseeLeaving(false);
		this.#changed();
	}

	/** Whether `entry` keeps this instance, whose machine and profile cannot change. */
	serves(entry: DesktopWebPageEntry): boolean {
		return entry.machine === this.machine && sameProfile(entry.profile, this.profile);
	}

	/** Shows the page at `place`, or hides it for null; a covered page swaps itself for a still. */
	place(place: DesktopWebPagePlace | null): void {
		if (this.#closed) return;
		if (place === null || place.bounds.width <= 0 || place.bounds.height <= 0) {
			this.#placed = false;
			this.#uncover();
		} else {
			this.#place = place;
			this.#surface.setBounds(place.bounds, place.cornerRadius);
			for (const popup of this.#popups) {
				popup.surface.setBounds(place.popupBounds, place.cornerRadius);
			}
			this.#placed = true;
			this.#updateCover();
		}
		this.#update();
	}

	/** The document shows still `stillId`, so the page hides under it. */
	stillShown(stillId: number): void {
		const still = this.#still;
		if (still === null || still.id !== stillId || still.shown) return;
		clearTimeout(still.timer);
		still.shown = true;
		this.#update();
	}

	focus(): void {
		if (this.takesInput) this.#top().focus();
	}

	/**
	 * Starts the person's selection of an element of what the page itself shows, which takes the
	 * keyboard; the document hears at once that none started when the page takes no input or shows
	 * its popup.
	 */
	pick(): void {
		if (this.takesInput && this.#top() === this.#surface && this.#operations.pick()) {
			this.focus();
			this.#changed();
			return;
		}
		this.#host.send({
			contentId: this.contentId,
			picked: null,
			type: 'desktop-web-page-pick-ended',
		});
	}

	/** Ends the person's selection of an element without a pick. */
	endPick(): void {
		this.#operations.endPick();
	}

	/** The reference of pick `pickId` for the Agent of terminal `presentationId`, if it holds. */
	reference(pickId: number, presentationId: string): number | null {
		return this.#operations.reference(pickId, presentationId);
	}

	navigate(navigation: PageNavigation): void {
		if (this.#closed) return;
		if (this.machine !== 'local' && !this.#connected) {
			// The address the person goes to waits for the machine; nothing else does.
			if (navigation.kind === 'open') this.#waiting = navigation.url;
			return;
		}
		if (navigation.kind === 'open') {
			this.#open(navigation.url);
			return;
		}
		if (!this.#surface.ended) {
			this.#surface.navigate(navigation);
			return;
		}
		// A page that closed itself opens again at the address it had.
		const address = this.#surface.address;
		if (navigation.kind === 'reload' && address !== undefined) this.#open(address);
	}

	zoom(change: 'in' | 'out' | 'reset'): void {
		if (!this.#closed) this.#top().zoom(change);
	}

	find(text: string, forward: boolean, next: boolean, matchCase: boolean): void {
		if (!this.#closed) this.#top().find(text, forward, next, matchCase);
	}

	endFind(): void {
		if (!this.#closed) this.#top().endFind();
	}

	toggleDevTools(): void {
		if (!this.#closed) this.#top().toggleDevTools();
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
		for (const surface of this.#surfaces()) {
			if (surface.acceptCertificate(promptId)) return;
		}
	}

	answerAuthentication(
		promptId: number,
		credentials: { readonly password: string; readonly username: string } | null,
	): void {
		for (const surface of this.#surfaces()) {
			if (surface.answerAuthentication(promptId, credentials)) return;
		}
	}

	/** Closes the page's debug connection, its programs' connections with it, and voids its token. */
	closeDebugConnection(): void {
		this.#operations.closeDebugConnection();
	}

	/** The person answered dialog `dialogId`; one that took their keyboard gives it back to the page. */
	answerDialog(dialogId: number, accept: boolean): void {
		const held = this.#dialogs.get(dialogId);
		if (held === undefined) return;
		this.#dialogs.delete(dialogId);
		held.answer(accept);
		this.#updateCover();
		this.#update();
		this.#changed();
		if (held.takesKeyboard) this.#host.keyboardReturned(this);
	}

	/** The person closes popup `popupId`, and with it every popup it opened. */
	closePopup(popupId: number): void {
		const popup = this.#popups.find((candidate) => candidate.popupId === popupId);
		if (popup !== undefined) this.#closePopups(popup.surface, false);
	}

	/** Sends the page's state now, as a document that just attached needs it. */
	report(): void {
		clearTimeout(this.#stateTimer);
		this.#stateTimer = undefined;
		if (this.#closed) return;
		this.#host.send(this.#state());
		this.#host.reportChanged(this);
	}

	/** What the page host reports of the page. */
	hostReport(): PageHostReport {
		return {
			confirmsLeaving: this.#operations.confirmsLeaving,
			contentId: this.contentId,
			debugConnection: this.#operations.debugConnection,
			peek: this.#peek,
			shows: { title: this.#surface.title, url: this.#surface.address ?? null },
			state: this.#operations.state(),
		};
	}

	/**
	 * Runs `operation` for `operator` within `deadline`, after the page's operations before it, until
	 * `withdrawal` aborts it. The page runs as one that shows while operations use it, wherever it
	 * is, and keeps the keyboard where the person has it.
	 */
	async operate(
		operator: PageOperator,
		operation: PageOperation,
		deadline: number,
		withdrawal: AbortSignal,
	): Promise<PageOperationAnswer> {
		if (this.#closed) return answerOf({ kind: 'failed', reason: 'content-unavailable' });
		this.#operating += 1;
		clearTimeout(this.#operatedTimer);
		this.#operatedTimer = undefined;
		this.#update();
		const size = this.#unshownSize();
		// A capture of a page no window showed takes the size of its view, which only a place gives.
		if (this.#place === null) this.#surface.setBounds({ ...size, x: 0, y: 0 }, 0);
		try {
			return await this.#operations.operate(operator, operation, deadline, size, withdrawal);
		} finally {
			this.#refusesKeyboard = false;
			this.#operating -= 1;
			if (this.#operating === 0 && !this.#closed) {
				this.#operatedTimer = setTimeout(() => {
					this.#operatedTimer = undefined;
					this.#update();
				}, OPERATED_MILLISECONDS);
			}
		}
	}

	/**
	 * Runs the page's leave check and ends its contents, unless the page asks before it is left:
	 * then it stays as it is, and this answers false.
	 */
	async unload(): Promise<boolean> {
		if (this.#closed) return true;
		this.#leaving = true;
		const left = await this.#operations.leave();
		this.#leaving = left;
		return left;
	}

	/**
	 * Follows `route`, the page host's latest word on the page's machine, or none for a page host that
	 * left: the page loads only once its partition names a front of a connected machine, and shows the
	 * machine's card otherwise.
	 */
	route(route: DesktopWebPageRoute | null): void {
		if (this.#closed || this.machine === 'local') return;
		this.#routings += 1;
		const routing = this.#routings;
		const proxy = route?.proxy ?? null;
		const connects = route?.state === 'online' && proxy !== null;
		if (!connects) this.#disconnect(route?.state === 'too-old' ? 'too-old' : 'unreachable');
		const routed = (reaches: boolean): void => {
			if (this.#closed || routing !== this.#routings || !connects) return;
			if (reaches) this.#connect();
			else this.#disconnect('unreachable');
		};
		routePartition(this.partition, pageSession(this.partition), proxy).then(routed, () =>
			routed(false),
		);
	}

	/** Ends the page instance: what it asked is refused, and its popups and its process go. */
	close(): void {
		if (this.#closed) return;
		this.#closed = true;
		clearTimeout(this.#stateTimer);
		clearTimeout(this.#operatedTimer);
		this.#operations.dispose();
		clearTimeout(this.#still?.timer);
		for (const prompt of this.#prompts.values()) prompt.answer(false);
		this.#prompts.clear();
		// Chromium withdraws the dialogs of contents it ends.
		this.#dialogs.clear();
		const surfaces = this.#surfaces();
		this.#popups = [];
		for (const surface of surfaces) surface.close();
	}

	#surfaceOwner(): PageSurfaceOwner {
		return {
			allows: (grant, origin) => this.#decisions.get(`${origin}\n${grant}`) === true,
			askPermission: (surface, grants, origin, answer) =>
				this.#askPermission(surface, grants, origin, answer),
			changed: () => {
				this.#update();
				this.#changed();
				this.#operations.changed();
			},
			dialogOpened: (surface, dialog, answer) => this.#dialogOpened(surface, dialog, answer),
			dialogsWithdrawn: (surface) => {
				if (this.#dropDialogs(surface)) this.#changed();
			},
			downloadStarted: (item, path) => this.#downloadStarted(item, path),
			ended: (surface, hadKeyboard) => this.#surfaceEnded(surface, hadKeyboard),
			focused: () => {
				if (this.#refusesKeyboard) {
					this.#refusesKeyboard = false;
					this.#host.keyboardRefused(this);
				} else {
					this.#host.focused(this);
				}
			},
			found: (activeMatch, matches) => {
				this.#host.send({
					activeMatch,
					contentId: this.contentId,
					matches,
					type: 'desktop-web-page-found',
				});
			},
			keyPressed: (input) => this.#operations.pickKey(input) || this.#host.keyPressed(this, input),
			pressed: () => this.#host.pressed(this),
			menuRequested: (surface, params) => {
				if (!this.shown) return;
				this.#host.openMenu(surface, params, {
					openInNewTab: this.#peek ? null : (url) => this.#requestPage(url, true),
					reachableHere: (url) => this.machine === 'local' || !isLoopbackAddress(url),
				});
			},
			navigationStarted: (surface) => {
				if (surface === this.#surface) this.#started = true;
				this.#dropPrompts(surface);
				if (this.#dropDialogs(surface)) this.#changed();
			},
			newPageRequested: (url, background) => {
				// A page asks for a new page beside it, which only the document can place; a page the
				// person does not see asks for none, and none asks for many.
				if (this.shown && this.#mayOpen()) this.#requestPage(url, background);
			},
			nextPromptId: () => {
				this.#promptIds += 1;
				return this.#promptIds;
			},
			partition: this.partition,
			proxied: this.machine !== 'local',
			popupRequested: (opener, url) => {
				if (!this.shown || this.#popups.length >= POPUPS || !this.#mayOpen()) return null;
				return (guest) => this.#popupOpened(opener, guest, url);
			},
			recordEvent: this.#host.recordEvent,
			shows: (surface) => this.shown && this.#top() === surface,
			stacksNewPages: () => this.#peek,
			stayed: (surface, leaving) => this.#stayed(surface, leaving),
		};
	}

	/** Asks the document for a new page beside this one, which the window shows unless `background`. */
	#requestPage(url: string, background: boolean): void {
		this.#host.send({
			background,
			contentId: this.contentId,
			type: 'desktop-web-page-open-requested',
			url,
		});
	}

	/** What the page shows: its last popup, else its own surface. */
	#top(): PageSurface {
		return this.#popups.at(-1)?.surface ?? this.#surface;
	}

	#surfaces(): PageSurface[] {
		return [this.#surface, ...this.#popups.map((popup) => popup.surface)];
	}

	#open(url: string): void {
		if (this.#surface.ended) {
			this.#surface = new PageSurface(this.#window, this.#owner, {
				session: pageSession(this.partition),
			});
			this.#operations.bind(this.#surface);
			if (this.#place !== null) {
				this.#surface.setBounds(this.#place.bounds, this.#place.cornerRadius);
			}
			this.#host.viewsChanged(this, false);
		}
		this.#started = true;
		this.#surface.open(url);
	}

	/** The machine's front serves the page: its card goes, and it loads the address that waited. */
	#connect(): void {
		if (this.#connected) return;
		this.#connected = true;
		for (const surface of this.#surfaces()) surface.hold(null);
		const address = this.#waiting;
		this.#waiting = undefined;
		// A page that closed itself stays closed until the person opens it again.
		if (address !== undefined && !this.#surface.ended) this.#open(address);
		this.#update();
		this.#changed();
	}

	/**
	 * The page has no way out through its machine: it shows the machine's card, which the page's own
	 * loads leave as it is, and keeps its address for the load once the machine connects. Its popups
	 * and its debug connection close, as the connections they used through the machine ended.
	 */
	#disconnect(reason: 'too-old' | 'unreachable'): void {
		if (this.#connected) {
			this.#connected = false;
			if (!this.#surface.ended) this.#waiting = this.#surface.address ?? this.#waiting;
			for (const popup of this.#popups) {
				if (popup.opener === this.#surface) this.#closePopups(popup.surface, false);
			}
			this.#operations.closeDebugConnection();
		}
		this.#surface.hold({ kind: reason === 'too-old' ? 'machine-too-old' : 'machine-unreachable' });
		this.#update();
		this.#changed();
	}

	/** Whether operations use the page, or used it a moment ago. */
	get #operated(): boolean {
		return this.#operating > 0 || this.#operatedTimer !== undefined;
	}

	/** The size the page has for operations until a window shows it: its place's, else the window's. */
	#unshownSize(): { readonly height: number; readonly width: number } {
		const [contentWidth = UNSHOWN_WIDTH, contentHeight = UNSHOWN_HEIGHT] =
			this.#window.isDestroyed() ? [] : this.#window.getContentSize();
		return {
			height: this.#place?.bounds.height ?? contentHeight,
			width: this.#place?.bounds.width ?? contentWidth,
		};
	}

	#popupOpened(opener: PageSurface, guest: WebContents | undefined, url: string): WebContents {
		const surface = new PageSurface(
			this.#window,
			this.#owner,
			guest === undefined ? { session: pageSession(this.partition) } : { guest },
		);
		// Electron passes no contents only for a window it would load itself, which a page's link asks
		// for; such a popup has no opener, and opens its address here.
		if (guest === undefined) surface.open(url);
		this.#popupIds += 1;
		this.#popups = [...this.#popups, { opener, popupId: this.#popupIds, surface }];
		if (this.#place !== null) {
			surface.setBounds(this.#place.popupBounds, this.#place.cornerRadius);
		}
		this.#update();
		this.#host.viewsChanged(this, false);
		this.#changed();
		return surface.contents;
	}

	#surfaceEnded(surface: PageSurface, hadKeyboard: boolean): void {
		if (this.#closed) return;
		if (surface !== this.#surface) {
			this.#closePopups(surface, hadKeyboard);
			return;
		}
		// A page may close itself while it has been at one address only; it shows why, and a reload
		// opens it again. Electron ends its popups with it. One that unloads ends for good.
		this.#dropPrompts(surface);
		if (!this.#leaving) surface.showCard({ kind: 'closed' });
		this.#host.viewsChanged(this, hadKeyboard);
	}

	/** Closes popup `root` and every popup it opened, as Electron ends a window's popups with it. */
	#closePopups(root: PageSurface, keyboardLeft: boolean): void {
		const ending = new Set<PageSurface>([root]);
		// An opener always comes before the popups it opened.
		for (const popup of this.#popups) {
			if (ending.has(popup.opener)) ending.add(popup.surface);
		}
		const keyboard = keyboardLeft || [...ending].some((surface) => surface.focused);
		this.#popups = this.#popups.filter((popup) => !ending.has(popup.surface));
		for (const surface of ending) {
			this.#dropPrompts(surface);
			surface.close();
		}
		this.#update();
		this.#host.viewsChanged(this, keyboard);
		this.#changed();
	}

	/**
	 * Holds a dialog of `surface` for the person, who answers it in the page's place over its still,
	 * unless an Agent's operation runs on the page: nobody waits on the dialog then, so it is answered
	 * at once, an alert accepted and a confirm or prompt dismissed, as Playwright answers them, and
	 * the operation's answer names it. A prompt, which only a frame Electron left its own `prompt`
	 * opens, is dismissed, as Electron dismisses it.
	 */
	#dialogOpened(surface: PageSurface, dialog: PageDialog, answer: (accept: boolean) => void): void {
		if (surface === this.#surface && this.#operations.running) {
			const accepted = dialog.kind === 'alert';
			answer(accepted);
			this.#operations.dialogAnswered(dialog, accepted);
			return;
		}
		if (dialog.kind === 'prompt' || this.#closed || this.#dialogs.size >= DIALOGS) {
			answer(false);
			return;
		}
		const { kind, message, origin } = dialog;
		this.#holdDialog({ answer, kind, message, origin, surface });
	}

	/**
	 * Asks the person whether to leave the page of `surface`, which asks before it is left and stayed
	 * at a navigation, as Chrome asks; `leaving` gives what goes there after all. Only a page the
	 * person sees asks, never at an Agent's operation, which fails instead, nor at an unload, which has
	 * a question of its own. The page runs on meanwhile, and leaving goes where it last wanted to.
	 */
	#stayed(surface: PageSurface, leaving: Promise<(() => void) | null>): void {
		if (!this.shown || this.#leaving || this.#operations.running) return;
		void leaving.then((leave) => {
			if (leave === null || !this.shown || surface.ended) return;
			const answer = (leaves: boolean): void => {
				if (leaves) leave();
			};
			for (const [dialogId, held] of this.#dialogs) {
				if (held.kind !== 'leave' || held.surface !== surface) continue;
				this.#dialogs.set(dialogId, { ...held, answer });
				return;
			}
			this.#holdDialog({ answer, kind: 'leave', message: '', origin: null, surface });
		});
	}

	#holdDialog(dialog: Omit<HeldDialog, 'takesKeyboard'>): void {
		this.#dialogIds += 1;
		this.#dialogs.set(this.#dialogIds, {
			...dialog,
			takesKeyboard: this.#host.hasKeyboard(this),
		});
		this.#updateCover();
		this.#update();
		this.#changed();
	}

	/**
	 * Dismisses the dialogs of `surface`, which Chromium withdrew or which leave with its document;
	 * its page goes on, and its navigation proceeds, only once each is answered.
	 */
	#dropDialogs(surface: PageSurface): boolean {
		let dropped = false;
		for (const [dialogId, held] of this.#dialogs) {
			if (held.surface !== surface) continue;
			this.#dialogs.delete(dialogId);
			held.answer(false);
			dropped = true;
		}
		if (dropped) {
			this.#updateCover();
			this.#update();
		}
		return dropped;
	}

	/** The dialog the page itself waits on, which it does not at the question about leaving it. */
	#heldDialog(): PageDialogNote | null {
		for (const { kind, message } of this.#dialogs.values()) {
			if (kind !== 'leave') return { kind, message };
		}
		return null;
	}

	/** The dialog the document shows: the first one of the topmost surface that has one. */
	#shownDialog(): PageState['dialog'] {
		for (const surface of [...this.#surfaces()].reverse()) {
			for (const [dialogId, held] of this.#dialogs) {
				if (held.surface !== surface) continue;
				const { kind, message, origin, takesKeyboard } = held;
				return { dialogId, kind, message, origin, takesKeyboard };
			}
		}
		return null;
	}

	/**
	 * Covers the page while the layout covers it or one of its dialogs waits, as the document then
	 * shows its still with the dialog over it.
	 */
	#updateCover(): void {
		const place = this.#place;
		if (!this.#placed || place === null) return;
		const covered = place.covered || this.#dialogs.size > 0;
		if (covered && !this.#covered) this.#cover();
		else if (!covered && this.#covered) this.#uncover();
		else if (this.#still !== null && place.picture) void this.#follow(this.#still);
	}

	#cover(): void {
		this.#covered = true;
		this.#stillIds += 1;
		const still: PageStill = {
			followed: false,
			id: this.#stillIds,
			last: null,
			shown: !this.#top().visible,
			timer: undefined,
		};
		this.#still = still;
		void this.#follow(still);
	}

	/**
	 * Hands the document the covered page's still: one once the page has loaded, and while the
	 * document shows the page as a picture, one each second in which the page changed. A page nobody
	 * saw yet has drawn nothing to capture, so it is tried until there is something.
	 */
	async #follow(still: PageStill): Promise<void> {
		if (still.followed) return;
		still.followed = true;
		for (;;) {
			const surface = this.#top();
			const picture = this.#place?.picture === true;
			const { loading } = surface;
			// A page that loads gets a still at once, and the next one once it has loaded.
			if (still.last === null || picture || !loading) {
				const image = await withTimeout(surface.capture(), STILL_CAPTURE_MILLISECONDS).catch(
					() => null,
				);
				if (this.#still !== still || this.#closed) return;
				if (image === null || image.isEmpty()) {
					this.stillShown(still.id);
				} else if (picture) {
					const small = pictureOf(image);
					const pixels = small.toBitmap();
					if (still.last === null || !still.last.equals(pixels)) {
						const bytes = bytesOf(small.toJPEG(PICTURE_JPEG_QUALITY));
						this.#sendStill(still, surface, { bytes, type: 'image/jpeg' });
					}
					still.last = pixels;
				} else {
					still.last = image.toPNG();
					this.#sendStill(still, surface, { bytes: bytesOf(still.last), type: 'image/png' });
					if (!loading) break;
				}
			}
			await delay(still.last === null ? STILL_RETRY_MILLISECONDS : STILL_RENEWAL_MILLISECONDS);
			if (this.#still !== still || this.#closed) return;
		}
		still.followed = false;
		this.#update();
	}

	#sendStill(still: PageStill, surface: PageSurface, image: StillImage): void {
		this.#host.send({
			contentId: this.contentId,
			image,
			popupId: this.#popups.find((popup) => popup.surface === surface)?.popupId ?? null,
			stillId: still.id,
			type: 'desktop-web-page-still',
		});
		// A document that never says it shows the still still gets its menu over the page.
		if (still.shown || still.timer !== undefined) return;
		still.timer = setTimeout(() => this.stillShown(still.id), STILL_SHOWN_MILLISECONDS);
	}

	#uncover(): void {
		this.#covered = false;
		const still = this.#still;
		if (still === null) return;
		this.#still = null;
		clearTimeout(still.timer);
		this.#update();
		this.#host.send({
			contentId: this.contentId,
			image: null,
			popupId: null,
			stillId: still.id,
			type: 'desktop-web-page-still',
		});
	}

	/** Shows what the page shows, hides the rest, and tells the window when input comes or goes. */
	#update(): void {
		if (this.#closed) return;
		const shown = this.shown;
		const top = this.#top();
		// A covered page shows until the document shows its still.
		const uncovered = !this.#covered || this.#still?.shown === false;
		const operated = this.#operated || this.#operations.debugConnection;
		for (const surface of this.#surfaces()) {
			const isTop = surface === top;
			const visible = shown && isTop && surface.card === null && uncovered;
			surface.setVisible(visible);
			if (visible && surface === this.#surface) this.#operations.shown();
			// What a popup covers keeps running as a page that shows, as Chrome's page behind a sign-in
			// window does, so it answers the popup at once; so does a page operations or a debug
			// connection use, and one that draws for its still.
			const used = operated && surface === this.#surface;
			const followed = isTop && this.#still?.followed === true;
			surface.setBackgroundThrottling(!used && !followed && (!shown || isTop));
		}
		const takesInput = this.takesInput;
		// A selection is of what the page itself shows while the person can use it.
		if (this.#operations.picking && (!takesInput || top !== this.#surface)) {
			this.#operations.endPick();
		}
		if (takesInput === this.#tookInput) return;
		this.#tookInput = takesInput;
		this.#host.inputChanged(this);
	}

	#askPermission(
		surface: PageSurface,
		grants: readonly DesktopWebPageGrant[],
		origin: string,
		answer: (granted: boolean) => void,
	): void {
		const decided = (grant: DesktopWebPageGrant) => this.#decisions.get(`${origin}\n${grant}`);
		// Nothing is asked for what the person does not see, so none takes a camera unnoticed. A page
		// they let notify them does so from behind too, where its notifications are of use.
		if (!this.shown || this.#top() !== surface) {
			answer(grants.every((grant) => grant === 'notifications' && decided(grant) === true));
			return;
		}
		const open = grants.filter((grant) => decided(grant) === undefined);
		if (grants.some((grant) => decided(grant) === false)) {
			answer(false);
			return;
		}
		const permission = permissionOf(open);
		if (open.length === 0 || permission === null || this.#prompts.size >= PENDING_PERMISSIONS) {
			answer(open.length === 0);
			return;
		}
		this.#promptIds += 1;
		this.#prompts.set(this.#promptIds, { answer, grants: open, origin, permission, surface });
		this.#changed();
	}

	/** Refuses what `surface` still asks, as its document left or it ended. */
	#dropPrompts(surface: PageSurface): void {
		let dropped = this.#dropDialogs(surface);
		for (const [promptId, prompt] of this.#prompts) {
			if (prompt.surface !== surface) continue;
			this.#prompts.delete(promptId);
			prompt.answer(false);
			dropped = true;
		}
		if (dropped) this.#changed();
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

	/** Leaves a download that ended out of the page's state, as its line left. */
	dismissDownload(downloadId: number): void {
		const index = this.#downloads.findIndex(
			(download) => download.downloadId === downloadId && download.state !== 'progressing',
		);
		if (index < 0) return;
		this.#downloads.splice(index, 1);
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

	#changed(): void {
		if (this.#closed || this.#stateTimer !== undefined) return;
		this.#stateTimer = setTimeout(() => this.report(), 0);
	}

	#state(): PageState {
		const surface = this.#surface;
		const popup = this.#popups.at(-1);
		return {
			canGoBack: surface.canGoBack,
			canGoForward: surface.canGoForward,
			card: surface.card,
			confirmsLeaving: this.#operations.confirmsLeaving || this.#operations.foreseesAsking,
			contentId: this.contentId,
			debugConnection: this.#operations.debugConnection,
			dialog: this.#shownDialog(),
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
			loading: surface.loading,
			picking: this.#operations.picking,
			permissionPrompts: [...this.#prompts].map(([promptId, prompt]) => ({
				origin: prompt.origin,
				permission: prompt.permission,
				promptId,
			})),
			popup:
				popup === undefined
					? null
					: {
							card: popup.surface.card,
							loading: popup.surface.loading,
							origin: popup.surface.origin,
							popupId: popup.popupId,
							title: popup.surface.title,
						},
			title: surface.title,
			type: 'desktop-web-page-state',
			url: surface.shownUrl,
			zoomPercent: this.#top().zoomPercent,
		};
	}
}
