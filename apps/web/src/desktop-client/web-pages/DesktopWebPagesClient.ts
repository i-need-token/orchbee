import {
	DesktopWebPagesMainMessageSchema,
	type DesktopWebPagesMainMessage,
	type DesktopWebPagesRendererMessage,
} from '@orchbee/desktop-client-protocol';

import type {
	WorkbenchWebPageEvent,
	WorkbenchWebPageKey,
	WorkbenchWebPageLogins,
	WorkbenchWebPageLoginsCleared,
	WorkbenchWebPageNavigation,
	WorkbenchWebPageReference,
	WorkbenchWebPageSlot,
	WorkbenchWebPageStill,
	WorkbenchWebPages,
	WorkbenchWebPagesSnapshot,
	WorkbenchWebPeekRequest,
} from '../../workbench';

type CatalogMessage = Extract<
	DesktopWebPagesRendererMessage,
	{ readonly type: 'desktop-web-pages-catalog-changed' }
>;

/** One web content of the Session, as Main runs it: its machine, its profile and its address. */
export type DesktopWebPageCatalogEntry = CatalogMessage['pages'][number];

type StillMessage = Extract<
	DesktopWebPagesMainMessage,
	{ readonly type: 'desktop-web-page-still' }
>;

type PeekOpenMessage = Extract<
	DesktopWebPagesRendererMessage,
	{ readonly type: 'desktop-web-peek-open-requested' }
>;

/** A Peek this document opened that has not ended: its page once Main named it, and whether Main knows of it. */
interface OpenPeek {
	contentId: string | null;
	sent: boolean;
}

/** What a Peek's profile tells Main, without the absent identity of a new Temporary instance. */
function peekProfile(profile: WorkbenchWebPeekRequest['profile']): PeekOpenMessage['profile'] {
	switch (profile.kind) {
		case 'default':
			return { kind: 'default' };
		case 'named':
			return { kind: 'named', profileId: profile.profileId };
		case 'temporary':
			return profile.temporaryId === undefined
				? { kind: 'temporary' }
				: { kind: 'temporary', temporaryId: profile.temporaryId };
	}
}

const EMPTY: WorkbenchWebPagesSnapshot = {
	found: new Map(),
	pages: new Map(),
	sandboxed: null,
	stills: new Map(),
};

/** A still as an address the window's policy lets an image show, which allows `data:` but not `blob:`. */
function stillSource({ bytes, type }: NonNullable<StillMessage['image']>): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.addEventListener('load', () => {
			if (typeof reader.result === 'string') resolve(reader.result);
			else reject(new Error('A still did not read as an address.'));
		});
		reader.addEventListener('error', () => reject(new Error('A still did not read.')));
		reader.readAsDataURL(new Blob([bytes.slice()], { type }));
	});
}

/**
 * This document's web-pages port. Main runs the Session's web pages beside the window and lays each
 * over the place the window shows it in; the window sends the catalog of pages, where it shows them
 * and the keys it keeps, and Main reports each page's state, stills, keys and focus. The catalog,
 * layout and keys go only when they change. A Peek's page is no page of the catalog: Main has the
 * Server name it for this window's record there, and what the window knew of it goes when it ends,
 * unless it entered the layout.
 */
export class DesktopWebPagesClient implements WorkbenchWebPages {
	/** The contents of the catalog last sent. */
	#catalogued: ReadonlySet<string> = new Set();
	/** Each clear of a profile's sign-ins Main has not answered yet, by the document's number for it. */
	readonly #clears = new Map<number, (cleared: WorkbenchWebPageLoginsCleared) => void>();
	/** This window's record at the Server, which a Peek names; null where the window has none. */
	#clientId: (() => Promise<string | null>) | null = null;
	#disposed = false;
	readonly #events = new Set<(event: WorkbenchWebPageEvent) => void>();
	/**
	 * The last ask that a page take the keyboard, with what had the document's focus then; null once
	 * the document has asked for the keyboard itself.
	 */
	#pageAsked: { readonly focused: Element | null } | null = null;
	readonly #listeners = new Set<() => void>();
	/** Each leave check of every page Main has not answered yet, by the document's number for it. */
	readonly #leaves = new Map<number, (asking: readonly string[]) => void>();
	readonly #peeks = new Map<number, OpenPeek>();
	readonly #port: MessagePort;
	/** Each reference to a picked element Main has not answered yet, by the document's number for it. */
	readonly #references = new Map<number, (reference: WorkbenchWebPageReference) => void>();
	readonly #sent = new Map<string, string>();
	#lastClearId = 0;
	#lastLeaveId = 0;
	#lastPeekId = 0;
	#lastReferenceId = 0;
	#snapshot = EMPTY;
	/** The newest still Main sent for each page, which an earlier one still reading never replaces. */
	readonly #stillIds = new Map<string, number>();

	constructor(port: MessagePort) {
		this.#port = port;
		port.addEventListener('message', ({ data }) => this.#receive(data));
		port.start();
	}

	/**
	 * Sends every web content of the Session, whenever one is added, removed or changes; what the
	 * window knew of a page that left goes with it.
	 */
	catalog(pages: readonly DesktopWebPageCatalogEntry[]): void {
		this.#sendChanged({ pages: [...pages], type: 'desktop-web-pages-catalog-changed' });
		this.#catalogued = new Set(pages.map(({ contentId }) => contentId));
		this.#forgetUnshown();
	}

	/** Names this window's record at the Server, which each Peek it opens from now on names. */
	bindClient(clientId: () => Promise<string | null>): void {
		this.#clientId = clientId;
	}

	dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		for (const settle of this.#clears.values()) settle({ kind: 'failed' });
		this.#clears.clear();
		for (const settle of this.#leaves.values()) settle([]);
		this.#leaves.clear();
		for (const settle of this.#references.values()) settle({ kind: 'unanswered' });
		this.#references.clear();
		this.#peeks.clear();
		this.#events.clear();
		this.#listeners.clear();
		this.#port.close();
	}

	/**
	 * Runs the leave check of every page the window runs, the Peek's included, before the window shows
	 * another Session: resolves the contents whose pages ask before they are left, while the others
	 * unload until `stay`, or shortly by themselves. A document that ends first resolves none.
	 */
	leaveAll(): Promise<readonly string[]> {
		if (this.#disposed) return Promise.resolve([]);
		this.#lastLeaveId += 1;
		const leaveId = this.#lastLeaveId;
		return new Promise((settle) => {
			this.#leaves.set(leaveId, settle);
			this.#send({ leaveId, type: 'desktop-web-pages-leave-requested' });
		});
	}

	/** The window stays after a leave check after all: the pages it unloaded load again at once. */
	stay(): void {
		this.#send({ type: 'desktop-web-pages-stay-requested' });
	}

	readonly acceptCertificate = (contentId: string, promptId: number): void => {
		this.#send({ contentId, promptId, type: 'desktop-web-page-certificate-accepted' });
	};

	readonly answerAuthentication = (
		contentId: string,
		promptId: number,
		credentials: { readonly password: string; readonly username: string } | null,
	): void => {
		this.#send({
			contentId,
			credentials:
				credentials === null
					? null
					: { password: credentials.password, username: credentials.username },
			promptId,
			type: 'desktop-web-page-authentication-answered',
		});
	};

	readonly answerDialog = (contentId: string, dialogId: number, accept: boolean): void => {
		this.#send({ accept, contentId, dialogId, type: 'desktop-web-page-dialog-answered' });
	};

	readonly answerPermission = (contentId: string, promptId: number, allow: boolean): void => {
		this.#send({ allow, contentId, promptId, type: 'desktop-web-page-permission-answered' });
	};

	readonly cancelDownload = (downloadId: number): void => {
		this.#send({ downloadId, type: 'desktop-web-page-download-cancel-requested' });
	};

	readonly dismissDownload = (downloadId: number): void => {
		this.#send({ downloadId, type: 'desktop-web-page-download-dismissed' });
	};

	readonly cancelPick = (contentId: string): void => {
		this.#send({ contentId, type: 'desktop-web-page-pick-cancelled' });
	};

	readonly clearLogins = (
		profile: WorkbenchWebPageLogins,
		leave: boolean,
	): Promise<WorkbenchWebPageLoginsCleared> => {
		if (this.#disposed) return Promise.resolve({ kind: 'failed' });
		this.#lastClearId += 1;
		const clearId = this.#lastClearId;
		return new Promise((settle) => {
			this.#clears.set(clearId, settle);
			this.#send({
				clearId,
				leave,
				profile:
					profile.kind === 'named'
						? { kind: 'named', profileId: profile.profileId }
						: { kind: 'default' },
				type: 'desktop-web-profile-clear-requested',
			});
		});
	};

	readonly closeDebugConnection = (contentId: string): void => {
		this.#send({ contentId, type: 'desktop-web-page-debug-connection-close-requested' });
	};

	readonly closePeek = (peekId: number, leave: boolean): void => {
		const peek = this.#peeks.get(peekId);
		if (peek === undefined) return;
		if (peek.sent) {
			this.#send({ leave, peekId, type: 'desktop-web-peek-close-requested' });
			return;
		}
		// Main never heard of it, so nothing needs leaving; it ends as Main would end it.
		this.#peeks.delete(peekId);
		queueMicrotask(() => this.#emit({ kind: 'peek-ended', peekId, reason: 'closed' }));
	};

	readonly closePopup = (contentId: string, popupId: number): void => {
		this.#send({ contentId, popupId, type: 'desktop-web-page-popup-close-requested' });
	};

	/** Ends a page's find, whose last result goes with it. */
	readonly endFind = (contentId: string): void => {
		this.#send({ contentId, type: 'desktop-web-page-find-ended' });
		if (!this.#snapshot.found.has(contentId)) return;
		const found = new Map(this.#snapshot.found);
		found.delete(contentId);
		this.#publish({ ...this.#snapshot, found });
	};

	readonly find = (
		contentId: string,
		find: {
			readonly forward: boolean;
			readonly matchCase: boolean;
			readonly next: boolean;
			readonly text: string;
		},
	): void => {
		this.#send({ contentId, ...find, type: 'desktop-web-page-find-requested' });
	};

	readonly focus = (contentId: string): void => {
		this.#pageAsked = { focused: document.activeElement };
		this.#send({ contentId, type: 'desktop-web-page-focus-requested' });
	};

	readonly focusWindow = (): void => {
		this.#pageAsked = null;
		this.#send({ type: 'desktop-web-pages-window-focus-requested' });
	};

	readonly getSnapshot = (): WorkbenchWebPagesSnapshot => this.#snapshot;

	readonly keys = (keys: readonly WorkbenchWebPageKey[]): void => {
		this.#sendChanged({
			keys: keys.map((key) => ({ ...key })),
			type: 'desktop-web-pages-keys-changed',
		});
	};

	readonly layout = (slots: readonly WorkbenchWebPageSlot[]): void => {
		this.#sendChanged({
			slots: slots.map((slot) => ({ ...slot, bounds: { ...slot.bounds } })),
			type: 'desktop-web-pages-layout-changed',
		});
	};

	readonly listen = (listener: (event: WorkbenchWebPageEvent) => void): (() => void) => {
		this.#events.add(listener);
		return () => this.#events.delete(listener);
	};

	readonly navigate = (contentId: string, navigation: WorkbenchWebPageNavigation): void => {
		this.#send({
			contentId,
			navigation:
				navigation.kind === 'open'
					? { kind: 'open', url: navigation.url }
					: { kind: navigation.kind },
			type: 'desktop-web-page-navigation-requested',
		});
	};

	readonly openPeek = (request: WorkbenchWebPeekRequest): number => {
		this.#lastPeekId += 1;
		const peekId = this.#lastPeekId;
		const peek: OpenPeek = { contentId: null, sent: false };
		this.#peeks.set(peekId, peek);
		const { machine, opener, profile, url } = request;
		const refuse = (): void => {
			if (this.#disposed || this.#peeks.get(peekId) !== peek) return;
			this.#peeks.delete(peekId);
			this.#emit({ kind: 'peek-ended', peekId, reason: 'refused' });
		};
		void (this.#clientId?.() ?? Promise.resolve(null)).then((clientId) => {
			if (this.#disposed || this.#peeks.get(peekId) !== peek) return;
			if (clientId === null) {
				refuse();
				return;
			}
			peek.sent = true;
			this.#send({
				clientId,
				machine,
				peekId,
				profile: peekProfile(profile),
				type: 'desktop-web-peek-open-requested',
				url,
				...(opener === undefined
					? {}
					: {
							opener:
								opener.kind === 'page'
									? { contentId: opener.contentId, kind: 'page' }
									: { kind: 'terminal', presentationId: opener.presentationId },
						}),
			});
		}, refuse);
		return peekId;
	};

	readonly pick = (contentId: string): void => {
		this.#send({ contentId, type: 'desktop-web-page-pick-requested' });
	};

	readonly reference = (
		contentId: string,
		pickId: number,
		presentationId: string,
	): Promise<WorkbenchWebPageReference> => {
		if (this.#disposed) return Promise.resolve({ kind: 'unanswered' });
		this.#lastReferenceId += 1;
		const referenceId = this.#lastReferenceId;
		return new Promise((settle) => {
			this.#references.set(referenceId, settle);
			this.#send({
				contentId,
				pickId,
				presentationId,
				referenceId,
				type: 'desktop-web-page-reference-requested',
			});
		});
	};

	readonly revealDownload = (downloadId: number): void => {
		this.#send({ downloadId, type: 'desktop-web-page-download-reveal-requested' });
	};

	readonly stillShown = (contentId: string, stillId: number): void => {
		this.#send({ contentId, stillId, type: 'desktop-web-page-still-shown' });
	};

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	readonly toggleDevTools = (contentId: string): void => {
		this.#send({ contentId, type: 'desktop-web-page-devtools-requested' });
	};

	readonly zoom = (contentId: string, zoom: 'in' | 'out' | 'reset'): void => {
		this.#send({ contentId, type: 'desktop-web-page-zoom-requested', zoom });
	};

	#send(message: DesktopWebPagesRendererMessage): void {
		if (!this.#disposed) this.#port.postMessage(message);
	}

	/** Sends a whole list only when it differs from the one last sent of its kind. */
	#sendChanged(message: DesktopWebPagesRendererMessage): void {
		const written = JSON.stringify(message);
		if (this.#sent.get(message.type) === written) return;
		this.#sent.set(message.type, written);
		this.#send(message);
	}

	#publish(next: WorkbenchWebPagesSnapshot): void {
		this.#snapshot = next;
		for (const listener of this.#listeners) listener();
	}

	#emit(event: WorkbenchWebPageEvent): void {
		for (const listener of this.#events) listener(event);
	}

	/** Lets go of what the window knew of pages neither the catalog nor a Peek holds any more. */
	#forgetUnshown(): void {
		const kept = new Set(this.#catalogued);
		for (const { contentId } of this.#peeks.values()) if (contentId !== null) kept.add(contentId);
		for (const contentId of this.#stillIds.keys()) {
			if (!kept.has(contentId)) this.#stillIds.delete(contentId);
		}
		const keep = <Value>(entries: ReadonlyMap<string, Value>): ReadonlyMap<string, Value> =>
			[...entries.keys()].every((contentId) => kept.has(contentId))
				? entries
				: new Map([...entries].filter(([contentId]) => kept.has(contentId)));
		const { found, pages: states, stills } = this.#snapshot;
		const next = {
			...this.#snapshot,
			found: keep(found),
			pages: keep(states),
			stills: keep(stills),
		};
		if (next.found !== found || next.pages !== states || next.stills !== stills)
			this.#publish(next);
	}

	#receive(data: unknown): void {
		const parsed = DesktopWebPagesMainMessageSchema.safeParse(data);
		if (this.#disposed || !parsed.success) return;
		const message = parsed.data;
		switch (message.type) {
			case 'desktop-web-pages-ready':
				this.#publish({ ...this.#snapshot, sandboxed: message.sandboxed });
				return;
			case 'desktop-web-page-state': {
				const pages = new Map(this.#snapshot.pages);
				pages.set(message.contentId, {
					canGoBack: message.canGoBack,
					canGoForward: message.canGoForward,
					card: message.card,
					confirmsLeaving: message.confirmsLeaving,
					debugConnection: message.debugConnection,
					dialog: message.dialog,
					downloads: message.downloads,
					loading: message.loading,
					permissionPrompts: message.permissionPrompts,
					picking: message.picking,
					popup: message.popup,
					title: message.title,
					url: message.url,
					zoomPercent: message.zoomPercent,
				});
				this.#publish({ ...this.#snapshot, pages });
				return;
			}
			case 'desktop-web-page-focused': {
				// What the person went on to since this document asked for the page keeps the keyboard, as
				// the address field of a page they just opened does, though the closing menu gave it back
				// to the page before. Main hands it back where the document asked for it itself since.
				if (message.requested) {
					if (this.#pageAsked === null) return;
					const focused = document.activeElement;
					if (
						focused !== null &&
						focused !== document.body &&
						focused !== this.#pageAsked.focused
					) {
						this.focusWindow();
						return;
					}
				}
				this.#emit({ contentId: message.contentId, kind: 'focused' });
				return;
			}
			case 'desktop-web-page-key-pressed':
				this.#emit({ contentId: message.contentId, keyId: message.keyId, kind: 'key-pressed' });
				return;
			case 'desktop-web-page-pressed':
				this.#emit({ contentId: message.contentId, kind: 'pressed' });
				return;
			case 'desktop-web-page-still':
				this.#receiveStill(message);
				return;
			case 'desktop-web-page-found': {
				const found = new Map(this.#snapshot.found);
				found.set(message.contentId, {
					activeMatch: message.activeMatch,
					matches: message.matches,
				});
				this.#publish({ ...this.#snapshot, found });
				return;
			}
			case 'desktop-web-page-open-requested':
				this.#emit({
					background: message.background,
					contentId: message.contentId,
					kind: 'open-requested',
					url: message.url,
				});
				return;
			case 'desktop-web-profile-cleared': {
				const settle = this.#clears.get(message.clearId);
				if (settle === undefined) return;
				this.#clears.delete(message.clearId);
				settle(message.outcome);
				return;
			}
			case 'desktop-web-pages-left': {
				const settle = this.#leaves.get(message.leaveId);
				if (settle === undefined) return;
				this.#leaves.delete(message.leaveId);
				settle(message.contentIds);
				return;
			}
			case 'desktop-web-peek-opened': {
				const peek = this.#peeks.get(message.peekId);
				if (peek === undefined) return;
				peek.contentId = message.contentId;
				this.#emit({ contentId: message.contentId, kind: 'peek-opened', peekId: message.peekId });
				return;
			}
			case 'desktop-web-peek-confirms-leaving':
				if (this.#peeks.has(message.peekId)) {
					this.#emit({ kind: 'peek-confirms-leaving', peekId: message.peekId });
				}
				return;
			case 'desktop-web-peek-ended':
				if (!this.#peeks.delete(message.peekId)) return;
				// A page that entered the layout is the catalog's now; any other goes with its Peek.
				this.#forgetUnshown();
				this.#emit({ kind: 'peek-ended', peekId: message.peekId, reason: message.reason });
				return;
			case 'desktop-web-page-pick-ended':
				this.#emit({
					contentId: message.contentId,
					kind: 'pick-ended',
					picked:
						message.picked === null
							? null
							: {
									address: message.picked.address,
									name: message.picked.name,
									path: message.picked.path,
									pickId: message.picked.pickId,
									role: message.picked.role,
								},
				});
				return;
			case 'desktop-web-page-reference': {
				const settle = this.#references.get(message.referenceId);
				if (settle === undefined) return;
				this.#references.delete(message.referenceId);
				settle({ element: message.element, kind: 'answered' });
				return;
			}
		}
	}

	#receiveStill({ contentId, image, popupId, stillId }: StillMessage): void {
		if (image === null) {
			// One still reading is withdrawn too.
			this.#stillIds.delete(contentId);
			if (!this.#snapshot.stills.has(contentId)) return;
			const stills = new Map(this.#snapshot.stills);
			stills.delete(contentId);
			this.#publish({ ...this.#snapshot, stills });
			return;
		}
		this.#stillIds.set(contentId, stillId);
		void stillSource(image).then(
			(source) => {
				if (this.#disposed || this.#stillIds.get(contentId) !== stillId) return;
				const still: WorkbenchWebPageStill = { popupId, source, stillId };
				const stills = new Map(this.#snapshot.stills);
				stills.set(contentId, still);
				this.#publish({ ...this.#snapshot, stills });
			},
			() => undefined,
		);
	}
}
