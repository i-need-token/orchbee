import {
	TerminalPresentationIdSchema,
	WorkbenchWorkspaceIdSchema,
} from '@orchbee/workbench-client-protocol';
import { z } from 'zod';

/** A product version as the window pointer names one: 1 to 64 printable ASCII characters. */
const DesktopWindowVersionSchema = z.string().regex(/^[!-~]{1,64}$/u);

/** The identity of one place request, which its reply names: 1 to 64 printable ASCII characters. */
const DesktopWindowRequestIdSchema = z.string().regex(/^[!-~]{1,64}$/u);

/**
 * Where a relaunched window opens: the terminal the window displayed, the one renderer reload
 * recovery keeps, or without one the Workspace it had selected.
 */
export const DesktopRelaunchPlaceSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('terminal'), presentationId: TerminalPresentationIdSchema }),
	z.strictObject({ kind: z.literal('workspace'), workspaceId: WorkbenchWorkspaceIdSchema }),
]);

/** A product terminal's identity as `status server` lists it: 32 lowercase hexadecimal digits. */
const DesktopTerminalIdSchema = z.string().regex(/^[0-9a-f]{32}$/u);

/**
 * Why an update waits on the Session: it runs a background program its Worker would end, a
 * connected Client cannot come back to a new Server by itself, another restart of it is still under
 * way, a Terminal Host must be replaced, which restarts every terminal and so waits for the person,
 * or another reason, such as a restart that failed.
 */
const DesktopUpdateWaitSchema = z.enum([
	'background-programs',
	'busy',
	'clients',
	'host-required',
	'other',
]);

/**
 * Where the Session's move onto this window's version stands while its Server runs an older
 * version: `updating` while Main moves it, or why it waits.
 */
const DesktopSessionUpdateStateSchema = z.union([DesktopUpdateWaitSchema, z.literal('updating')]);

/**
 * An update under way: its step, and how many of the Session's managed machines (`machines`) that
 * step still waits for, which install the version first.
 */
const DesktopUpdateRunningSchema = z.strictObject({
	machines: z.number().int().nonnegative(),
	state: z.literal('running'),
	step: z.enum(['downloading', 'installing', 'switching']),
});

/**
 * Where the update onto an offered version stands: under way, or stopped at its last try, which a
 * press tries again. It stopped because it waits for the Session, whose Server moves it by itself
 * once that ends when `movesItself`; because reading the release feed, the download or the install
 * failed; or because the newer window did not open, which a confirmed Host replacement may have
 * stopped the Session for (`session-stopped`).
 */
const DesktopUpdateProgressSchema = z.discriminatedUnion('state', [
	DesktopUpdateRunningSchema,
	z.strictObject({
		movesItself: z.boolean(),
		reason: z.union([
			DesktopUpdateWaitSchema,
			z.enum([
				'check-failed',
				'download-failed',
				'install-failed',
				'launch-failed',
				'session-stopped',
			]),
		]),
		state: z.literal('stopped'),
	}),
]);

/** How the Session Server's run that was to download a version ended, in the Server's own words. */
const DesktopUpdateDownloadResultSchema = z.enum([
	'check-failed',
	'download-failed',
	'install-failed',
	'installed',
	'up-to-date',
]);

/**
 * What Update offers: the active window `version` this window switches to by itself, offered while
 * that switch waits, as for unsaved edits or the person's answer; else the ready `version`, staged
 * by an automatic run, that a click installs, after which the window switches by itself; else a
 * `version` that the person asked for before anything downloaded it, until the store names it ready;
 * else, while the Session runs `sessionVersion`, older than this window, a move of the Session to
 * this window's own `version`, with where that move stands and whether, once what it waits for ends,
 * the Session's Server moves it there by itself (`movesItself`). An offer the person has seen stays
 * until the window switched, whether they pressed it or the window switches to its version by
 * itself, and `progress` says where that update stands; a move of the Session has one only while it
 * runs because the person asked for it. With nothing for Update to offer, it names the terminals
 * left: the Session runs `version`, but its Worker's moves ended with the product terminals
 * `terminalIds` still on Terminal Hosts as old as `hostVersion`, where they keep running until the
 * person restarts them; no Update moves them.
 */
const DesktopWindowUpdateOfferSchema = z.discriminatedUnion('kind', [
	z.strictObject({
		kind: z.literal('window'),
		progress: DesktopUpdateProgressSchema.optional(),
		version: DesktopWindowVersionSchema,
	}),
	z.strictObject({
		kind: z.literal('install'),
		progress: DesktopUpdateProgressSchema.optional(),
		version: DesktopWindowVersionSchema,
	}),
	z.strictObject({
		kind: z.literal('download'),
		progress: DesktopUpdateProgressSchema,
		version: DesktopWindowVersionSchema,
	}),
	z.strictObject({
		kind: z.literal('session'),
		movesItself: z.boolean(),
		progress: DesktopUpdateRunningSchema.optional(),
		state: DesktopSessionUpdateStateSchema,
		sessionVersion: DesktopWindowVersionSchema,
		version: DesktopWindowVersionSchema,
	}),
	z.strictObject({
		hostVersion: DesktopWindowVersionSchema,
		kind: z.literal('terminals-left'),
		terminalIds: z.array(DesktopTerminalIdSchema).min(1),
		version: DesktopWindowVersionSchema,
	}),
]);

/**
 * Restart terminals for a Session too old for this window to join, whose terminals only the Orchbee
 * that started it can end, offered once the Session's restart answered that they cannot move and
 * while the release store holds that Orchbee: `offered` until the person asks; `opened` once a
 * console window runs that Orchbee's `server stop`, which asks for the Session's name, while Main
 * waits for the Session to stop; or `command`, the command that stops it, when no console window
 * could open.
 */
const DesktopOlderSessionStopSchema = z.discriminatedUnion('state', [
	z.strictObject({ state: z.literal('offered') }),
	z.strictObject({ state: z.literal('opened') }),
	z.strictObject({
		command: z
			.string()
			.min(1)
			.max(64 * 1024),
		state: z.literal('command'),
	}),
]);

/** The most bytes the store's document of release notes may hold, the bound its writer keeps to. */
export const DESKTOP_RELEASE_NOTES_MAXIMUM_BYTES = 512 * 1024;

/**
 * What Main sends the page over the window-update port: what Update offers, or null while it offers
 * nothing, whenever that changes and once when the port opens; the text of the store's document of
 * release notes, which says what the newest version the store or the Server knows and those before
 * it changed, or null while the store holds none, whenever that changes and when the port opens over
 * a store that holds one: Main reads nothing in it; while a clicked install runs, that
 * it runs, then that it ended (`installed`) or failed; after a switch or move it could not carry
 * out, the `reason` it waits and whether the Session's Server moves the Session by itself once that
 * reason ends (`movesItself`); once launching the newer window failed, that it did, and whether a
 * confirmed Host replacement had stopped the Session first (`sessionStopped`), which Reconnect
 * starts again; when a Terminal Host must be replaced, the question the page asks before every
 * terminal restarts, and its withdrawal once the Session runs the version after all, so nothing
 * restarts; once a confirmed replacement, or the console a Session too old to join was stopped
 * from, stopped the Session for this window's own version, that the page loads again, which starts
 * the Session; while a switch or Session move first waits for the Session's managed machines to
 * install the version, how many still do (`pending`), and 0 once none does or the wait ended; a
 * request for the place the window shows, which the page answers with a reply naming the same
 * `requestId`; or, for a Session too old to join, where its terminals' restart stands (`stop`).
 */
export const DesktopWindowUpdateMainMessageSchema = z.discriminatedUnion('type', [
	z.strictObject({
		offer: DesktopWindowUpdateOfferSchema.nullable(),
		type: z.literal('desktop-window-update-offered'),
	}),
	z.strictObject({
		document: z.string().max(DESKTOP_RELEASE_NOTES_MAXIMUM_BYTES).nullable(),
		type: z.literal('desktop-window-update-notes'),
	}),
	z.strictObject({
		state: z.enum(['failed', 'installed', 'installing']),
		type: z.literal('desktop-window-update-install'),
	}),
	z.strictObject({
		movesItself: z.boolean(),
		reason: DesktopUpdateWaitSchema,
		type: z.literal('desktop-window-update-waiting'),
	}),
	z.strictObject({
		pending: z.number().int().nonnegative(),
		type: z.literal('desktop-window-update-machines'),
	}),
	z.strictObject({ type: z.literal('desktop-window-update-reload') }),
	z.strictObject({
		sessionStopped: z.boolean(),
		type: z.literal('desktop-window-update-failed'),
	}),
	z.strictObject({ type: z.literal('desktop-window-update-host-replacement') }),
	z.strictObject({ type: z.literal('desktop-window-update-host-replacement-withdrawn') }),
	z.strictObject({
		requestId: DesktopWindowRequestIdSchema,
		type: z.literal('desktop-window-update-place-requested'),
	}),
	z.strictObject({
		stop: DesktopOlderSessionStopSchema,
		type: z.literal('desktop-window-update-older-session'),
	}),
]);

/**
 * What the page sends Main over the same port: a request to carry out what Main last offered,
 * naming its version so a request made for an earlier offer does nothing else, with the place the
 * window shows, which a relaunched window opens at; a request to read the offer again, the release
 * store from disk once an update check settles and the terminals left once the page restarted them;
 * the person's answer to a Host replacement's question; the reply to a place request, with the
 * place the window shows (null for none), naming that request by `requestId`; for a Session too
 * old to join, the request to open the console that stops it, again after it opened; or, since only
 * the page can ask the Session's Server for a download, that the person asked for a `version`
 * nothing has downloaded, which Main installs and switches to once the store names it ready, and
 * how that run ended (`result`).
 */
export const DesktopWindowUpdateRendererMessageSchema = z.discriminatedUnion('type', [
	z.strictObject({
		place: DesktopRelaunchPlaceSchema.nullable(),
		type: z.literal('desktop-window-update-requested'),
		version: DesktopWindowVersionSchema,
	}),
	z.strictObject({
		type: z.literal('desktop-window-update-refresh'),
	}),
	z.strictObject({
		confirmed: z.boolean(),
		type: z.literal('desktop-window-update-host-replacement-answer'),
	}),
	z.strictObject({
		place: DesktopRelaunchPlaceSchema.nullable(),
		requestId: DesktopWindowRequestIdSchema,
		type: z.literal('desktop-window-update-place'),
	}),
	z.strictObject({ type: z.literal('desktop-window-update-older-session-stop') }),
	z.strictObject({
		type: z.literal('desktop-window-update-download-requested'),
		version: DesktopWindowVersionSchema,
	}),
	z.strictObject({
		result: DesktopUpdateDownloadResultSchema,
		type: z.literal('desktop-window-update-download-ended'),
	}),
]);

export type DesktopOlderSessionStop = z.infer<typeof DesktopOlderSessionStopSchema>;
export type DesktopRelaunchPlace = z.infer<typeof DesktopRelaunchPlaceSchema>;
export type DesktopSessionUpdateState = z.infer<typeof DesktopSessionUpdateStateSchema>;
export type DesktopUpdateDownloadResult = z.infer<typeof DesktopUpdateDownloadResultSchema>;
export type DesktopUpdateProgress = z.infer<typeof DesktopUpdateProgressSchema>;
export type DesktopUpdateWait = z.infer<typeof DesktopUpdateWaitSchema>;
export type DesktopWindowUpdateOffer = z.infer<typeof DesktopWindowUpdateOfferSchema>;
export type DesktopWindowUpdateMainMessage = z.infer<typeof DesktopWindowUpdateMainMessageSchema>;
export type DesktopWindowUpdateRendererMessage = z.infer<
	typeof DesktopWindowUpdateRendererMessageSchema
>;
