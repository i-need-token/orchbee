import { z } from 'zod';

/** An identity as the Workbench writes one: 32 lowercase hexadecimal digits, never all zero. */
const DesktopWebIdentitySchema = z
	.string()
	.regex(/^[0-9a-f]{32}$/u)
	.refine((value) => /[1-9a-f]/u.test(value), 'An identity is never all zero');

/** The web content a message is about, by the `contentId` the Session's Workbench gave it. */
export const DesktopWebPageIdSchema = DesktopWebIdentitySchema;

/**
 * The number of one question about a page, one still, download or pick, or one request, which an
 * answer names.
 */
const DesktopWebPageNumberSchema = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);

/**
 * An element the person picked in a page, named for a reference, made of the page's untrusted text
 * made safe to type into a terminal: the page's address without its query, fragment or
 * credentials, or its site alone; the element's role, else its tag; its accessible name, else its
 * text, on one line of at most 80 characters with no control or format characters, never the value
 * of what a person types into; and up to three enclosing landmarks, else its nearest parents, then
 * its tag, joined by ` > `.
 */
const DesktopWebPagePickedSchema = z.strictObject({
	address: z
		.string()
		.max(512)
		.regex(/^https?:\/\/[!-~]+$/u),
	name: z
		.string()
		.max(160)
		.regex(/^[^\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]*$/u),
	path: z
		.string()
		.max(200)
		.regex(/^[a-z][a-z0-9-]*(?: > [a-z][a-z0-9-]*)*$/u),
	pickId: DesktopWebPageNumberSchema,
	role: z.string().regex(/^[A-Za-z][A-Za-z0-9-]{0,39}$/u),
});

/**
 * An absolute `http` or `https` address as a browser serializes it, as the Workbench bounds a web
 * content's: printable ASCII, a lowercase scheme, then a host, at most 8 KiB.
 */
const DesktopWebPageUrlSchema = z
	.string()
	.max(8 * 1024)
	.regex(/^https?:\/\/[!"$-.0->@-~][!-~]*$/u);

/**
 * The address a page shows, which a page can make longer than the Workbench keeps: an `http` or
 * `https` address of printable ASCII, at most the 2 MiB a browser's address bar takes.
 */
const DesktopWebPageShownUrlSchema = z
	.string()
	.max(2 * 1024 * 1024)
	.regex(/^https?:\/\/[!-~]+$/u);

/** Where a question comes from: a scheme, a host and a port, as `URL.origin` writes them. */
const DesktopWebPageOriginSchema = z
	.string()
	.max(1024)
	.regex(/^https?:\/\/[!-~]+$/u);

/** The machine a page reaches the network through: this computer, or a machine of the catalog. */
const DesktopWebPageMachineSchema = z.union([z.literal('local'), DesktopWebIdentitySchema]);

/** The logins a page keeps, as the Workbench names its profile. */
const DesktopWebPageProfileSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('default') }),
	z.strictObject({ kind: z.literal('named'), profileId: DesktopWebIdentitySchema }),
	z.strictObject({ kind: z.literal('temporary'), temporaryId: DesktopWebIdentitySchema }),
]);

/**
 * The profile a Peek's page opens with, as a command chooses one: a Temporary instance is a new blank
 * one unless `temporaryId` names a live one to share.
 */
const DesktopWebPeekProfileSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('default') }),
	z.strictObject({ kind: z.literal('named'), profileId: DesktopWebIdentitySchema }),
	z.strictObject({
		kind: z.literal('temporary'),
		temporaryId: DesktopWebIdentitySchema.optional(),
	}),
]);

/** Where a page opened from: a terminal, by its Presentation, or another page. */
const DesktopWebPageOpenerSchema = z.discriminatedUnion('kind', [
	z.strictObject({ contentId: DesktopWebPageIdSchema, kind: z.literal('page') }),
	z.strictObject({ kind: z.literal('terminal'), presentationId: DesktopWebIdentitySchema }),
]);

/** A profile whose logins the person clears: the Default profile or a named one. */
const DesktopWebLoginsSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('default') }),
	z.strictObject({ kind: z.literal('named'), profileId: DesktopWebIdentitySchema }),
]);

/**
 * One web content of the Session, as the window's snapshot holds it: its machine, its profile, and
 * the address it opens at, none for a new blank page.
 */
const DesktopWebPageEntrySchema = z.strictObject({
	contentId: DesktopWebPageIdSchema,
	machine: DesktopWebPageMachineSchema,
	profile: DesktopWebPageProfileSchema,
	url: DesktopWebPageUrlSchema.optional(),
});

/** A coordinate or length in the document's CSS pixels. */
const DesktopWebPageLengthSchema = z.number().min(-65_536).max(65_536);

/** Where a page shows, in the document's CSS pixels from the top left of its viewport. */
const DesktopWebPageBoundsSchema = z.strictObject({
	height: DesktopWebPageLengthSchema.nonnegative(),
	width: DesktopWebPageLengthSchema.nonnegative(),
	x: DesktopWebPageLengthSchema,
	y: DesktopWebPageLengthSchema,
});

/**
 * One page the document shows: where, whether something of the document, such as a menu or a
 * floating Area, covers any of it, which the page itself would hide, and how tall the header is that
 * the document draws at the top of the page's place over a popup the page opened, which shows below
 * that header. `picture` marks a covered page the document shows small as a picture that follows it.
 * `cornerRadius` rounds the page where its place reaches into the round corners of a floating frame,
 * in the document's CSS pixels.
 */
const DesktopWebPageSlotSchema = z.strictObject({
	bounds: DesktopWebPageBoundsSchema,
	contentId: DesktopWebPageIdSchema,
	cornerRadius: z.number().min(0).max(64),
	covered: z.boolean(),
	picture: z.boolean(),
	popupHeaderHeight: z.number().min(0).max(256),
});

/** What stands in a covered page's place: exactly what it drew, or a smaller picture of it. */
const DesktopWebPageStillImageSchema = z.strictObject({
	bytes: z.custom<Uint8Array>((value) => value instanceof Uint8Array),
	type: z.enum(['image/jpeg', 'image/png']),
});

/**
 * A key the document keeps while a page has the keyboard: the physical key as `KeyboardEvent.code`
 * names it with the complete set of modifiers, the document's own name for what it does, and whether
 * Main gives the keyboard back to the window before passing the key on, as a key that moves the
 * person into the document does.
 */
const DesktopWebPageKeySchema = z.strictObject({
	alt: z.boolean(),
	code: z.string().regex(/^[A-Za-z0-9]{1,32}$/u),
	control: z.boolean(),
	keyId: z.string().regex(/^[!-~]{1,128}$/u),
	meta: z.boolean(),
	shift: z.boolean(),
	takesKeyboard: z.boolean(),
});

/** What the person asks a page to do from its address bar or its keys. */
const DesktopWebPageNavigationSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('open'), url: DesktopWebPageUrlSchema }),
	z.strictObject({ kind: z.literal('back') }),
	z.strictObject({ kind: z.literal('forward') }),
	z.strictObject({ kind: z.literal('reload') }),
	z.strictObject({ kind: z.literal('stop') }),
]);

/** The most UTF-16 code units of a dialog's message that Main sends; it shortens longer ones. */
export const DESKTOP_WEB_PAGE_DIALOG_TEXT_LENGTH = 4096;

function uniqueContents(items: readonly { readonly contentId: string }[]): boolean {
	return new Set(items.map((item) => item.contentId)).size === items.length;
}

/**
 * What the document sends Main over the web-pages port.
 *
 * - The catalog: every web content of the Session, sent whole whenever one is added, removed, or
 *   changes machine or profile. Main starts a page only once the layout shows it, so a restore loads
 *   only the pages on screen; it closes a page whose content left the catalog, and opens a page whose
 *   machine or profile changed again, at the address it had. A document's first catalog decides
 *   which pages its predecessor left keep running.
 * - The layout: the pages the document shows, bottom to top, sent whole whenever one moves, appears,
 *   disappears or is covered; a page it does not list is hidden and keeps running.
 * - The keys the document keeps while a page has the keyboard, sent whole whenever they change.
 * - A request to give the keyboard to a page, or back to the window.
 * - That the document shows the still Main sent for a covered page.
 * - The person's navigation requests for a page, and their zoom, find and DevTools requests for what
 *   the page shows: its popup while it shows one.
 * - The person closing a page's popup from its header, or its debug connection from its address bar.
 * - The person's answers to a page's questions: a permission, a certificate the person accepts, the
 *   credentials a site asks for, or none, and a JavaScript dialog.
 * - A request to cancel a download, or to show a downloaded file in its folder.
 * - The window's Peek, by the document's number for it: opening one, with the window's client
 *   identity for the Server, which replaces the Peek before it without that one's leave check, as the
 *   document checks before it replaces one; and closing it, with its leave check unless the person
 *   chose to leave it. The layout places the Peek's page under its content once Main names it, as
 *   any page; the Peek ends without a request once the catalog holds its content, which then shows
 *   in the layout without loading again.
 * - The person clearing a profile's logins on this computer, on every machine, with the leave check
 *   of the pages that use it unless the person chose to leave them.
 * - Before the document shows another Session, the leave check of every page the window runs, and
 *   that the window stays after all, which loads the pages the check unloaded again at once; they
 *   load again shortly by themselves too.
 * - The person's selection of an element of a page, which then takes the keyboard, and its end
 *   without a pick; and the reference `@eN` of an element picked for the Agent of a terminal, by
 *   the terminal's presentation, which only that Agent's operations resolve.
 */
export const DesktopWebPagesRendererMessageSchema = z.discriminatedUnion('type', [
	z.strictObject({
		pages: z.array(DesktopWebPageEntrySchema).max(4096).refine(uniqueContents),
		type: z.literal('desktop-web-pages-catalog-changed'),
	}),
	z.strictObject({
		slots: z.array(DesktopWebPageSlotSchema).max(256).refine(uniqueContents),
		type: z.literal('desktop-web-pages-layout-changed'),
	}),
	z.strictObject({
		keys: z.array(DesktopWebPageKeySchema).max(512),
		type: z.literal('desktop-web-pages-keys-changed'),
	}),
	z.strictObject({
		contentId: DesktopWebPageIdSchema,
		type: z.literal('desktop-web-page-focus-requested'),
	}),
	z.strictObject({ type: z.literal('desktop-web-pages-window-focus-requested') }),
	z.strictObject({
		contentId: DesktopWebPageIdSchema,
		stillId: DesktopWebPageNumberSchema,
		type: z.literal('desktop-web-page-still-shown'),
	}),
	z.strictObject({
		contentId: DesktopWebPageIdSchema,
		navigation: DesktopWebPageNavigationSchema,
		type: z.literal('desktop-web-page-navigation-requested'),
	}),
	z.strictObject({
		contentId: DesktopWebPageIdSchema,
		type: z.literal('desktop-web-page-zoom-requested'),
		zoom: z.enum(['in', 'out', 'reset']),
	}),
	z.strictObject({
		contentId: DesktopWebPageIdSchema,
		forward: z.boolean(),
		matchCase: z.boolean(),
		next: z.boolean(),
		text: z.string().min(1).max(4096),
		type: z.literal('desktop-web-page-find-requested'),
	}),
	z.strictObject({
		contentId: DesktopWebPageIdSchema,
		type: z.literal('desktop-web-page-find-ended'),
	}),
	z.strictObject({
		contentId: DesktopWebPageIdSchema,
		type: z.literal('desktop-web-page-devtools-requested'),
	}),
	z.strictObject({
		allow: z.boolean(),
		contentId: DesktopWebPageIdSchema,
		promptId: DesktopWebPageNumberSchema,
		type: z.literal('desktop-web-page-permission-answered'),
	}),
	z.strictObject({
		contentId: DesktopWebPageIdSchema,
		promptId: DesktopWebPageNumberSchema,
		type: z.literal('desktop-web-page-certificate-accepted'),
	}),
	z.strictObject({
		contentId: DesktopWebPageIdSchema,
		credentials: z
			.strictObject({ password: z.string().max(4096), username: z.string().max(4096) })
			.nullable(),
		promptId: DesktopWebPageNumberSchema,
		type: z.literal('desktop-web-page-authentication-answered'),
	}),
	z.strictObject({
		accept: z.boolean(),
		contentId: DesktopWebPageIdSchema,
		dialogId: DesktopWebPageNumberSchema,
		type: z.literal('desktop-web-page-dialog-answered'),
	}),
	z.strictObject({
		contentId: DesktopWebPageIdSchema,
		popupId: DesktopWebPageNumberSchema,
		type: z.literal('desktop-web-page-popup-close-requested'),
	}),
	z.strictObject({
		contentId: DesktopWebPageIdSchema,
		type: z.literal('desktop-web-page-debug-connection-close-requested'),
	}),
	z.strictObject({
		downloadId: DesktopWebPageNumberSchema,
		type: z.literal('desktop-web-page-download-cancel-requested'),
	}),
	// The line of a download that ended left, so the page's state names the download no longer.
	z.strictObject({
		downloadId: DesktopWebPageNumberSchema,
		type: z.literal('desktop-web-page-download-dismissed'),
	}),
	z.strictObject({
		downloadId: DesktopWebPageNumberSchema,
		type: z.literal('desktop-web-page-download-reveal-requested'),
	}),
	z.strictObject({
		clientId: DesktopWebIdentitySchema,
		machine: DesktopWebPageMachineSchema,
		opener: DesktopWebPageOpenerSchema.optional(),
		peekId: DesktopWebPageNumberSchema,
		profile: DesktopWebPeekProfileSchema,
		type: z.literal('desktop-web-peek-open-requested'),
		url: DesktopWebPageUrlSchema,
	}),
	z.strictObject({
		leave: z.boolean(),
		peekId: DesktopWebPageNumberSchema,
		type: z.literal('desktop-web-peek-close-requested'),
	}),
	z.strictObject({
		clearId: DesktopWebPageNumberSchema,
		leave: z.boolean(),
		profile: DesktopWebLoginsSchema,
		type: z.literal('desktop-web-profile-clear-requested'),
	}),
	z.strictObject({
		leaveId: DesktopWebPageNumberSchema,
		type: z.literal('desktop-web-pages-leave-requested'),
	}),
	z.strictObject({ type: z.literal('desktop-web-pages-stay-requested') }),
	z.strictObject({
		contentId: DesktopWebPageIdSchema,
		type: z.literal('desktop-web-page-pick-requested'),
	}),
	z.strictObject({
		contentId: DesktopWebPageIdSchema,
		type: z.literal('desktop-web-page-pick-cancelled'),
	}),
	z.strictObject({
		contentId: DesktopWebPageIdSchema,
		pickId: DesktopWebPageNumberSchema,
		presentationId: DesktopWebIdentitySchema,
		referenceId: DesktopWebPageNumberSchema,
		type: z.literal('desktop-web-page-reference-requested'),
	}),
]);

/** A failure Chromium names, as `net::ERR_CONNECTION_REFUSED` is named without its prefix. */
const DesktopWebPageNetErrorSchema = z.string().regex(/^ERR_[A-Z0-9_]{1,60}$/u);

/**
 * What a page or its popup shows instead of itself, as a card the document draws where it would be: a
 * load that failed, a certificate the person may accept for this site, a site that asks the person to
 * sign in, a page process that ended or stopped answering, a page that closed itself, as a page may
 * while it has been at one address only, a machine the page cannot reach, or one whose Orchbee is of
 * a release that opens no pages. A reload opens a page that closed itself again; a popup has no
 * navigation, and the person closes it from its header.
 */
const DesktopWebPageCardSchema = z.discriminatedUnion('kind', [
	z.strictObject({ error: DesktopWebPageNetErrorSchema, kind: z.literal('load-failed') }),
	z.strictObject({
		error: DesktopWebPageNetErrorSchema,
		kind: z.literal('certificate'),
		origin: DesktopWebPageOriginSchema,
		promptId: DesktopWebPageNumberSchema,
	}),
	z.strictObject({
		kind: z.literal('authentication'),
		origin: DesktopWebPageOriginSchema,
		promptId: DesktopWebPageNumberSchema,
		takesKeyboard: z.boolean(),
	}),
	z.strictObject({ kind: z.literal('crashed') }),
	z.strictObject({ kind: z.literal('unresponsive') }),
	z.strictObject({ kind: z.literal('closed') }),
	z.strictObject({ kind: z.literal('machine-unreachable') }),
	z.strictObject({ kind: z.literal('machine-too-old') }),
]);

/**
 * A window a page opened at a size of its own, as a sign-in does, which shows over the page's place
 * below the document's header until it closes itself or the person closes it: the site it is at,
 * none while that has no address of its own, its title, whether it loads, and its card. The page
 * keeps running beneath it. Only the last popup a page opened shows; the one beneath shows again
 * once it closes.
 */
const DesktopWebPagePopupSchema = z.strictObject({
	card: DesktopWebPageCardSchema.nullable(),
	loading: z.boolean(),
	origin: DesktopWebPageOriginSchema.nullable(),
	popupId: DesktopWebPageNumberSchema,
	title: z.string().max(1024),
});

/** What a page asks the person to allow, asked only while the page shows. */
const DesktopWebPagePermissionPromptSchema = z.strictObject({
	origin: DesktopWebPageOriginSchema,
	permission: z.enum([
		'camera',
		'camera-microphone',
		'clipboard-read',
		'geolocation',
		'microphone',
		'notifications',
	]),
	promptId: DesktopWebPageNumberSchema,
});

/**
 * A dialog a page or its popup shows, which waits for the person: a JavaScript alert or confirm, what
 * it says, the site of the frame that asks, none for a frame without one, as `data` is, and whether
 * it takes the keyboard, as it does when the person was in the page; or `leave`, with neither a
 * message nor a site, whether to leave a page that asks before it is left and refused a navigation
 * for it. Main covers the page while it shows one, so the document shows the dialog over the page's
 * still. A navigation, or the page's end, withdraws it. Electron's pages have no `prompt`.
 */
const DesktopWebPageDialogSchema = z.strictObject({
	dialogId: DesktopWebPageNumberSchema,
	kind: z.enum(['alert', 'confirm', 'leave']),
	message: z.string().max(DESKTOP_WEB_PAGE_DIALOG_TEXT_LENGTH),
	origin: DesktopWebPageOriginSchema.nullable(),
	takesKeyboard: z.boolean(),
});

/** One download of a page into this computer's Downloads folder, under the name it took there. */
const DesktopWebPageDownloadSchema = z.strictObject({
	downloadId: DesktopWebPageNumberSchema,
	fileName: z.string().min(1).max(1024),
	receivedBytes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
	state: z.enum(['progressing', 'completed', 'cancelled', 'failed']),
	totalBytes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable(),
});

/**
 * What Main sends the document over the web-pages port.
 *
 * - First, whether Chromium's sandbox contains the pages; Main sends nothing else before it, and a
 *   window that receives none shows no pages.
 * - Each page's state whenever it changes, and every running page's once a document attaches: the
 *   address and title it shows, none before its first address, whether it loads, can go back or
 *   forward, the zoom of what it shows, the card it shows instead of itself, the permissions it and
 *   its popups ask for, the JavaScript dialog of the topmost of them that shows one, its last
 *   downloads, the popup it shows, whether a program may connect to it through its debug
 *   connection, which the address bar shows while it is open, whether the person selects an element
 *   of it, and whether it asks before it is left: it asked in its current load, or, for the window's
 *   Peek page, it holds a leave check Chromium runs, as its document listens for `beforeunload` and
 *   the person used it.
 * - That a page took the keyboard, when the document lets go of its own focused element, and
 *   whether the document had asked for it: an element focused since it asked keeps the keyboard.
 * - A still of a page the layout covers, which the document shows where the page was, below the
 *   header for a still of its popup, and answers once shown; Main then hides the page. Main sends
 *   none, a null image, once the page shows again. The image is PNG at the page's device pixels.
 * - A key of the document's that the person pressed while a page had the keyboard.
 * - A page's request to open an address as a new page beside it, with its machine and profile: a
 *   link or a window without a size of its own; a window with one is the page's popup.
 * - The result of a find.
 * - The window's Peek: its page, which the Server named and which opens under that content; that
 *   its page asks before it is left, which keeps it until the person chooses to leave it; and its
 *   end, as it entered the layout, closed, or got no page from the Server.
 * - How clearing a profile's logins ended: cleared, the pages that use it loaded again; not cleared,
 *   as the pages it names ask before they are left, while the others load again; or failed.
 * - The pages that ask before they are left, after the leave check of every page; the others
 *   unloaded.
 * - How the person's selection of an element of a page ended: with the element picked, or none, as
 *   when the person ended it, the page left its document or the person could no longer use it. And
 *   the reference a pick gives the Agent of a terminal, none once the page left the document the
 *   element was picked in.
 */
export const DesktopWebPagesMainMessageSchema = z.discriminatedUnion('type', [
	z.strictObject({ sandboxed: z.boolean(), type: z.literal('desktop-web-pages-ready') }),
	z.strictObject({
		canGoBack: z.boolean(),
		canGoForward: z.boolean(),
		card: DesktopWebPageCardSchema.nullable(),
		confirmsLeaving: z.boolean(),
		contentId: DesktopWebPageIdSchema,
		debugConnection: z.boolean(),
		dialog: DesktopWebPageDialogSchema.nullable(),
		downloads: z.array(DesktopWebPageDownloadSchema).max(8),
		loading: z.boolean(),
		permissionPrompts: z.array(DesktopWebPagePermissionPromptSchema).max(16),
		picking: z.boolean(),
		popup: DesktopWebPagePopupSchema.nullable(),
		title: z.string().max(1024),
		type: z.literal('desktop-web-page-state'),
		url: DesktopWebPageShownUrlSchema.nullable(),
		zoomPercent: z.number().int().min(25).max(500),
	}),
	z.strictObject({
		contentId: DesktopWebPageIdSchema,
		requested: z.boolean(),
		type: z.literal('desktop-web-page-focused'),
	}),
	z.strictObject({
		contentId: DesktopWebPageIdSchema,
		type: z.literal('desktop-web-page-pressed'),
	}),
	z.strictObject({
		contentId: DesktopWebPageIdSchema,
		image: DesktopWebPageStillImageSchema.nullable(),
		popupId: DesktopWebPageNumberSchema.nullable(),
		stillId: DesktopWebPageNumberSchema,
		type: z.literal('desktop-web-page-still'),
	}),
	z.strictObject({
		contentId: DesktopWebPageIdSchema,
		keyId: z.string().regex(/^[!-~]{1,128}$/u),
		type: z.literal('desktop-web-page-key-pressed'),
	}),
	z.strictObject({
		background: z.boolean(),
		contentId: DesktopWebPageIdSchema,
		type: z.literal('desktop-web-page-open-requested'),
		url: DesktopWebPageUrlSchema,
	}),
	z.strictObject({
		activeMatch: z.number().int().nonnegative(),
		contentId: DesktopWebPageIdSchema,
		matches: z.number().int().nonnegative(),
		type: z.literal('desktop-web-page-found'),
	}),
	z.strictObject({
		contentId: DesktopWebPageIdSchema,
		peekId: DesktopWebPageNumberSchema,
		type: z.literal('desktop-web-peek-opened'),
	}),
	z.strictObject({
		peekId: DesktopWebPageNumberSchema,
		type: z.literal('desktop-web-peek-confirms-leaving'),
	}),
	z.strictObject({
		peekId: DesktopWebPageNumberSchema,
		reason: z.enum(['adopted', 'closed', 'refused']),
		type: z.literal('desktop-web-peek-ended'),
	}),
	z.strictObject({
		clearId: DesktopWebPageNumberSchema,
		outcome: z.discriminatedUnion('kind', [
			z.strictObject({ kind: z.literal('cleared') }),
			z.strictObject({
				contentIds: z.array(DesktopWebPageIdSchema).min(1).max(4096),
				kind: z.literal('confirms-leaving'),
			}),
			z.strictObject({ kind: z.literal('failed') }),
		]),
		type: z.literal('desktop-web-profile-cleared'),
	}),
	z.strictObject({
		contentIds: z.array(DesktopWebPageIdSchema).max(4096),
		leaveId: DesktopWebPageNumberSchema,
		type: z.literal('desktop-web-pages-left'),
	}),
	z.strictObject({
		contentId: DesktopWebPageIdSchema,
		picked: DesktopWebPagePickedSchema.nullable(),
		type: z.literal('desktop-web-page-pick-ended'),
	}),
	z.strictObject({
		element: DesktopWebPageNumberSchema.nullable(),
		referenceId: DesktopWebPageNumberSchema,
		type: z.literal('desktop-web-page-reference'),
	}),
]);

export type DesktopWebPagesMainMessage = z.infer<typeof DesktopWebPagesMainMessageSchema>;
export type DesktopWebPagesRendererMessage = z.infer<typeof DesktopWebPagesRendererMessageSchema>;
