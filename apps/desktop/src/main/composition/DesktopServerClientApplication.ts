import { spawn } from 'node:child_process';
import { hostname } from 'node:os';
import { dirname, join } from 'node:path';

import {
	DESKTOP_SERVER_CONNECTION_IPC_CHANNEL,
	DESKTOP_SERVER_CONNECTION_PORT_ROLES,
	DESKTOP_SERVER_CONNECTION_REQUEST_IPC_CHANNEL,
	DESKTOP_SESSION_REJOIN_MILLISECONDS,
	DESKTOP_WINDOW_CAPTION_IPC_CHANNEL,
	DESKTOP_WINDOW_FAULT_IPC_CHANNEL,
	DESKTOP_WINDOW_RESIZE_LOOP_IPC_CHANNEL,
	DesktopServerConnectionDocumentSchema,
	DesktopWindowCaptionColorSchema,
	DesktopWindowFaultErrorClassSchema,
	DesktopWindowFaultSiteSchema,
	DesktopWindowResizeLoopSchema,
	type DesktopBackgroundAgentTarget,
	type DesktopInstalledShell,
	type DesktopRelaunchPlace,
	type DesktopServerConnectionBootstrap,
	type DesktopServerConnectionPortRole,
	type DesktopServerConnectionReply,
	type DesktopSessionRefusal,
} from '@orchbee/desktop-client-protocol';
import {
	BrowserWindow,
	MessageChannelMain,
	app,
	dialog,
	screen,
	shell,
	type MessagePortMain,
} from 'electron';

import {
	serveDesktopBackgroundStatus,
	type DesktopBackgroundStatusPort,
	type DesktopBackgroundStatusSink,
	type DesktopWindowBackground,
} from '../background-tray';
import { WindowContextMenus } from '../context-menus';
import { isSameDesktopRendererOrigin } from '../desktop-renderer-protocol';
import {
	admitsFileName,
	DesktopFileHostBroker,
	type DesktopFileHostRuntime,
	type DesktopQuitVeto,
	showOpenFilesDialog,
} from '../file-host';
import { detectInstalledShells } from '../installed-shells';
import {
	type DesktopNotificationClaims,
	serveDesktopNotificationClaims,
} from '../notification-claims';
import {
	containListenerFault,
	DesktopWindowFaultLog,
	type DesktopDiagnosticRecorder,
} from '../diagnostics';
import { followPageFrames } from '../page-frames';
import {
	DesktopProjectFolderAcquisitionBroker,
	DesktopProjectFolderAcquisitionRuntime,
} from '../project-folder-acquisition';
import {
	ServerConnectionRelay,
	readServerStartAnswer,
	readServerState,
	type ServerStartAnswer,
} from '../server-connection';
import type { DesktopMachinesAttachment, DesktopMachinesProcess } from '../remote-machines';
import type { DesktopSessionsAttachment, DesktopSessionsProcess } from '../session-switcher';
import { runStarHintStep, serveDesktopStarHint } from '../star-hint';
import type { DesktopWindowStateAttachment, DesktopWindowStateOwner } from '../window-state';
import { type DesktopPagesProcess, DesktopWebPages } from '../web-pages';
import type { DesktopWindowUpdateFocus, DesktopWindowUpdatePort } from '../window-update';
import { followRendererCrashes } from './followRendererCrashes';
import { withholdPageCredentials } from './withholdPageCredentials';

/** What the window's Client processes run under, and where its page comes from. */
export interface DesktopServerClientApplicationOptions {
	/**
	 * Keeps Desktop running behind its notification-area or menu-bar icon when the window closes
	 * while terminals run; absent where closing the window keeps its current behavior, and for a
	 * window started hidden.
	 */
	readonly background: DesktopWindowBackground | undefined;
	/** The version this window runs, which About shows. */
	readonly applicationVersion: string;
	readonly checkoutName: DesktopServerConnectionBootstrap['checkoutName'];
	readonly clientEnvironment: NodeJS.ProcessEnv;
	readonly clientExecutable: string;
	readonly distribution: DesktopServerConnectionBootstrap['distribution'];
	/**
	 * Given the first document's `server start` refusal, or null when it was not refused or why is
	 * unknown; true when Desktop exits instead, and that document is never connected.
	 */
	readonly exitsOnFirstStartAnswer: (refusal: DesktopSessionRefusal | null) => boolean;
	/** The person's home folder as the bundled Client reads it, each document's default folder. */
	readonly homeFolder: string;
	/**
	 * The saved machines' process, which each document's machines port reaches; absent while Desktop
	 * offers no remote machines, when Main closes that port at once.
	 */
	readonly machines: Pick<DesktopMachinesProcess, 'attach' | 'setWindow'> | undefined;
	/**
	 * The claims each document makes before it raises a notification about an Agent, which this
	 * computer's other Clients share, so one of them raises each Agent state.
	 */
	readonly notificationClaims: DesktopNotificationClaims;
	/** The Session's page host, which runs operations on the window's pages. */
	readonly pagesProcess: Pick<DesktopPagesProcess, 'follow'>;
	/** Appends one record to the daily diagnostic log; text values must be tokens. */
	readonly recordEvent: DesktopDiagnosticRecorder;
	readonly platform: NodeJS.Platform;
	readonly preloadPath: string;
	/**
	 * Holds a close of the window that would end a document whose File Bar holds unsaved edits, and
	 * hears the page's answer; absent for a window started hidden.
	 */
	readonly quitVeto: DesktopQuitVeto | undefined;
	/** The window icon on Linux, whose X11 window managers show the window's own; null elsewhere. */
	readonly windowIcon: string | null;
	/** Where the first document opens when Update relaunched this window; null otherwise. */
	readonly relaunchPlace: DesktopRelaunchPlace | null;
	readonly rendererUrl: URL;
	/** What names the window's Session to each process Main runs for it, as it is when one starts. */
	readonly sessionArguments: () => readonly string[];
	/**
	 * This computer's Sessions' process, which each document's sessions port reaches; absent where
	 * Desktop offers no Session switcher, when Main closes that port at once.
	 */
	readonly sessions: Pick<DesktopSessionsProcess, 'attach'> | undefined;
	/** A window started hidden for automation is never shown and neither restores nor records its place. */
	readonly windowHidden: boolean;
	readonly windowStateOwner: DesktopWindowStateOwner;
	/**
	 * Serves a document's window-update port with the focus of its window, what it returns ending that
	 * service, and says whether it can ever offer a newer version.
	 */
	readonly windowUpdate: {
		readonly offersUpdates: boolean;
		/** Whether an opening of Orchbee installed this window's version by itself. */
		installedOnOpening(): Promise<boolean>;
		serve(port: DesktopWindowUpdatePort, focus: DesktopWindowUpdateFocus): { close(): void };
		/** The place the window being switched shows, which the relaunched window opens at. */
		askPlace(): Promise<DesktopRelaunchPlace | null>;
		/**
		 * Switches to the newer version the store names active once its Client joins the Session; true
		 * once started.
		 */
		switchIfOffered(
			resolvePlace: () => Promise<DesktopRelaunchPlace | null>,
			asks: boolean,
		): Promise<boolean>;
		/**
		 * Once a document connected after `answer`, moves a Session older than this window onto its
		 * version, keeping every terminal, or offers that move with why it waits.
		 */
		moveSession(answer: ServerStartAnswer): Promise<void>;
		/**
		 * Before a refused start shows its refusal: restarts a Session too old for this window to
		 * join onto its version where that keeps its terminals, so the start runs again (`again`),
		 * or switches a window too old for the Session to the newer version the store names active
		 * (`left`); `refused` leaves the refusal to the page.
		 */
		recoverRefusedStart(answer: ServerStartAnswer): Promise<'again' | 'left' | 'refused'>;
		/** A switch is being checked or prepared; its own Session restart ends this connection. */
		readonly checking: boolean;
	};
}

const MACOS_TRAFFIC_LIGHT_POSITION = { x: 12, y: 12 } as const;
/** Matches the Workbench's horizontal Tab row so its controls share the caption buttons' center. */
const CAPTION_HEIGHT = 36;
/**
 * The Windows and Linux caption buttons show the page's chrome beneath them, in whatever theme it
 * has. Linux's is a transparent white because Electron's Linux frame reads transparent black, the
 * zero color, as no color and paints the system's frame color behind the buttons.
 */
const CAPTION_BACKGROUND = '#00000000';
const LINUX_CAPTION_BACKGROUND = '#ffffff00';
const HIDDEN_WINDOW_BOUNDS = { height: 720, width: 1100 } as const;
/** How often a window whose Server ended reads its Session while it waits for one. */
const REJOIN_READ_INTERVAL_MILLISECONDS = 1_000;
/**
 * How long a Session stays without the Server that ended before the window that lost it starts it:
 * long enough for the successor of a restart to have become its Server.
 */
const INTERRUPTED_MILLISECONDS = 2_000;
/**
 * How many times in the window's last ten minutes it starts a Session whose Server ended without a
 * stop by itself; a Server that keeps ending is the person's to start.
 */
const REVIVALS = 3;
const REVIVAL_WINDOW_MILLISECONDS = 10 * 60_000;
/** What a terminal link may open, as the page's own link policy permits. */
const EXTERNAL_LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
/** The capability under which a Session carries web pages; one of an earlier release lacks it. */
const WEB_PAGES_CAPABILITY = 'workbench-web-pages';

/** A link the page opens asks for a window; the person's browser takes it instead. */
function openExternalLink(address: string): void {
	let url: URL;
	try {
		url = new URL(address);
	} catch {
		return;
	}
	if (!EXTERNAL_LINK_PROTOCOLS.has(url.protocol)) return;
	// The page has already counted the link as opened, as the TUI counts an accepted request.
	shell.openExternal(url.href).catch(() => undefined);
}

/** Whether the window has focus, and how a place request hears that the window gains it. */
function windowFocus(window: BrowserWindow): DesktopWindowUpdateFocus {
	return {
		isFocused: () => !window.isDestroyed() && window.isFocused(),
		onFocus: (listener) => {
			window.on('focus', listener);
			return () => window.off('focus', listener);
		},
	};
}

/**
 * The Windows and Linux caption buttons' symbols take the color the page's theme gives them, each
 * time it changes; until the first document says, they keep the system's.
 */
function followPageCaptionColor(
	window: BrowserWindow,
	recordEvent: DesktopDiagnosticRecorder,
): void {
	window.webContents.ipc.on(
		DESKTOP_WINDOW_CAPTION_IPC_CHANNEL,
		containListenerFault(
			recordEvent,
			'ipc-window-caption',
			(_event: unknown, value: unknown) => {
				const symbolColor = DesktopWindowCaptionColorSchema.safeParse(value);
				if (!symbolColor.success || window.isDestroyed()) return;
				window.setTitleBarOverlay({ symbolColor: symbolColor.data });
			},
			undefined,
		),
	);
}

/**
 * Records the faults the window's pages report, by site and an uncaught error's class, and the runs
 * of their resize loops, under bounds that a page which keeps failing cannot exceed; returns what
 * writes the count it dropped once the window is gone.
 */
function recordPageFaults(
	window: BrowserWindow,
	recordEvent: DesktopDiagnosticRecorder,
): () => void {
	const log = new DesktopWindowFaultLog(recordEvent);
	window.webContents.ipc.on(
		DESKTOP_WINDOW_FAULT_IPC_CHANNEL,
		containListenerFault(
			recordEvent,
			'ipc-window-fault',
			(_event: unknown, value: unknown, errorClassValue: unknown) => {
				const site = DesktopWindowFaultSiteSchema.safeParse(value);
				if (!site.success) return;
				const errorClass = DesktopWindowFaultErrorClassSchema.safeParse(errorClassValue);
				log.record(site.data, errorClass.success ? errorClass.data : undefined);
			},
			undefined,
		),
	);
	window.webContents.ipc.on(
		DESKTOP_WINDOW_RESIZE_LOOP_IPC_CHANNEL,
		containListenerFault(
			recordEvent,
			'ipc-window-resize-loop',
			(_event: unknown, value: unknown) => {
				const loop = DesktopWindowResizeLoopSchema.safeParse(value);
				if (loop.success) log.recordResizeLoop(loop.data);
			},
			undefined,
		),
	);
	return () => log.dispose();
}

/**
 * Hides the window whose close became a hide. A macOS window hidden in full screen would leave its
 * empty Space behind, so it leaves full screen first and hides once it has.
 */
function hideWindow(window: BrowserWindow, platform: NodeJS.Platform): void {
	if (platform !== 'darwin' || !window.isFullScreen()) {
		window.hide();
		return;
	}
	window.once('leave-full-screen', () => {
		if (!window.isDestroyed()) window.hide();
	});
	window.setFullScreen(false);
}

/**
 * What Main holds for one document: its Client connection, the folder picker it may open, its
 * background-status port, its window-update port, its machines port, its sessions port, its
 * file-host port, its notification-claims port, its web-pages port, and its star-hint port.
 */
interface DocumentConnection {
	readonly backgroundStatus: DesktopBackgroundStatusPort;
	readonly document: string;
	readonly fileHost: DesktopFileHostBroker;
	readonly folderAcquisition: DesktopProjectFolderAcquisitionBroker;
	readonly machines: DesktopMachinesAttachment;
	readonly notificationClaims: { close(): void };
	readonly relay: { close(): void };
	readonly sessions: DesktopSessionsAttachment;
	readonly starHint: { close(): void };
	readonly webPages: { close(): void };
	readonly windowUpdate: { close(): void };
}

/** How the start a document asked for went: `refused` by a Server that runs, or `failed` otherwise. */
type DocumentStart = 'connected' | 'failed' | 'refused';

/** The page's background reports, each of which costs only its own call when it throws. */
function containBackgroundSink(
	sink: DesktopBackgroundStatusSink | undefined,
	recordEvent: DesktopDiagnosticRecorder,
): DesktopBackgroundStatusSink | undefined {
	if (sink === undefined) return undefined;
	const site = 'port-background-status';
	return {
		quitAllRequested: containListenerFault(
			recordEvent,
			site,
			sink.quitAllRequested.bind(sink),
			undefined,
		),
		sessionStopAnswered: containListenerFault(
			recordEvent,
			site,
			sink.sessionStopAnswered.bind(sink),
			undefined,
		),
		summaryChanged: containListenerFault(
			recordEvent,
			site,
			sink.summaryChanged.bind(sink),
			undefined,
		),
		windowRequested: containListenerFault(
			recordEvent,
			site,
			sink.windowRequested.bind(sink),
			undefined,
		),
	};
}

/** Electron rejects a load that another navigation of the same window replaced with `ERR_ABORTED`. */
function isSupersededLoad(error: unknown): boolean {
	return error instanceof Error && 'code' in error && error.code === 'ERR_ABORTED';
}

/**
 * Desktop as a Server Client: one window, whose every document holds one Client connection through
 * an `orchbee server connect` relay. Main keeps what belongs to this computer: the window, its place
 * on screen, and the native folder picker a new Project starts from. Closing the window ends only
 * this Client, and the Session's terminals keep running; a close while they run hides the window
 * instead, as the background lifecycle decides.
 */
export class DesktopServerClientApplication {
	/** The current document's connection, which a stop of the window's Session goes through. */
	#document: DocumentConnection | undefined;
	/** Where the last download of this run went. */
	#downloadFolder: string | null = null;
	/**
	 * The unsaved edits the window's last document left, until the next one of the same Session takes
	 * them or the window closes; they stay in memory, as Main neither reads nor writes them.
	 */
	#editsLeft: { readonly edits: string; readonly session: string } | null = null;
	/** When the window started a Session whose Server ended without a stop, within the last while. */
	#revivals: readonly number[] = [];
	/** Where the next document opens, as the last Session switch named it; taken once. */
	#nextPlace: DesktopRelaunchPlace | null = null;
	/** Read once, when the first document asks; a shell installed later shows after a restart. */
	#installedShells: Promise<DesktopInstalledShell[]> | undefined;
	readonly #options: DesktopServerClientApplicationOptions;
	#opening: Promise<void> | undefined;
	#window: BrowserWindow | undefined;
	/** The web pages of the window, while it is open. */
	#webPages: DesktopWebPages | undefined;
	#windowStateAttachment: DesktopWindowStateAttachment | undefined;

	constructor(options: DesktopServerClientApplicationOptions) {
		this.#options = options;
	}

	get hasWindow(): boolean {
		return this.#window !== undefined && !this.#window.isDestroyed();
	}

	/** The open window, which a dialog of Main's belongs to. */
	get window(): BrowserWindow | undefined {
		return this.hasWindow ? this.#window : undefined;
	}

	focusWindow(): void {
		const window = this.#window;
		if (window === undefined || window.isDestroyed() || this.#options.windowHidden) return;
		if (window.isMinimized()) window.restore();
		window.show();
		window.focus();
	}

	getWindowState(): 'full-screen' | 'maximized' | 'normal' | 'unavailable' {
		const window = this.#window;
		if (window === undefined || window.isDestroyed()) return 'unavailable';
		if (window.isFullScreen()) return 'full-screen';
		return window.isMaximized() ? 'maximized' : 'normal';
	}

	/**
	 * Loads the window's page again, whose new document connects to the Session `sessionArguments`
	 * names now, as a switch to another Session does, and opens at `place` when it still resolves.
	 */
	reloadWindow(place: DesktopRelaunchPlace | null = null): void {
		const window = this.#window;
		if (window === undefined || window.isDestroyed()) return;
		this.#nextPlace = place;
		window.webContents.reload();
	}

	/** Asks the current document's page to stop the Session under `stopId`; false without one. */
	requestSessionStop(stopId: string): boolean {
		return this.#document?.backgroundStatus.requestSessionStop(stopId) ?? false;
	}

	/** Sends a tray selection to the window's current Workbench. */
	requestAgentNavigation(target: DesktopBackgroundAgentTarget): void {
		this.#document?.backgroundStatus.requestAgentNavigation(target);
	}

	/** Whether the current document's File Bar holds unsaved edits, which a quit asks about first. */
	get unsavedEdits(): boolean {
		return this.#document?.fileHost.unsaved ?? false;
	}

	/**
	 * Asks the current document's page whether a quit may go ahead, naming the web pages that asked
	 * before they were left; false without one.
	 */
	askToQuit(quitId: number, pages: readonly string[]): boolean {
		return this.#document?.fileHost.askQuit(quitId, pages) ?? false;
	}

	/** Whether the window runs web pages, whose leave checks a quit runs first. */
	get runsPages(): boolean {
		return this.#webPages?.running ?? false;
	}

	/** Whether a web page of the window asked before it was left since its document loaded. */
	get pagesAsk(): boolean {
		return this.#webPages?.confirmsLeaving ?? false;
	}

	/**
	 * Runs the leave check of every web page the window runs: resolves the contents whose pages ask
	 * before they are left, while the others unload.
	 */
	leavePages(): Promise<readonly string[]> {
		return this.#webPages?.leaveAll() ?? Promise.resolve([]);
	}

	/** Loads the web pages a leave check unloaded again, as the window stays after all. */
	keepPages(): void {
		this.#webPages?.keepAll();
	}

	/** Opens the window, or brings the open one forward. */
	openWindow(): Promise<void> {
		if (this.hasWindow) {
			this.focusWindow();
			return Promise.resolve();
		}
		this.#opening ??= this.#open().finally(() => {
			this.#opening = undefined;
		});
		return this.#opening;
	}

	/** Records where the window is and waits for that record, before the process exits. */
	async settleWindowState(): Promise<void> {
		this.#windowStateAttachment?.capture();
		this.#windowStateAttachment?.dispose();
		this.#windowStateAttachment = undefined;
		await this.#options.windowStateOwner.flush().catch(() => undefined);
	}

	toggleWindowFullScreen(): boolean {
		const window = this.#window;
		if (window === undefined || window.isDestroyed()) return false;
		window.setFullScreen(!window.isFullScreen());
		return true;
	}

	toggleWindowMaximized(): boolean {
		const window = this.#window;
		if (window === undefined || window.isDestroyed() || window.isFullScreen()) return false;
		if (window.isMaximized()) window.unmaximize();
		else window.maximize();
		return true;
	}

	async #open(): Promise<void> {
		const options = this.#options;
		const launchState = options.windowHidden
			? { bounds: HIDDEN_WINDOW_BOUNDS, maximized: false }
			: await options.windowStateOwner.loadLaunchState({
					primaryWorkArea: screen.getPrimaryDisplay().workArea,
					workAreas: screen.getAllDisplays().map((display) => display.workArea),
				});
		const window = new BrowserWindow({
			...launchState.bounds,
			show: false,
			...(options.platform === 'darwin'
				? { trafficLightPosition: MACOS_TRAFFIC_LIGHT_POSITION }
				: {
						titleBarOverlay: {
							color: options.platform === 'linux' ? LINUX_CAPTION_BACKGROUND : CAPTION_BACKGROUND,
							height: CAPTION_HEIGHT,
						},
					}),
			titleBarStyle: 'hidden',
			...(options.windowIcon === null ? {} : { icon: options.windowIcon }),
			webPreferences: {
				allowRunningInsecureContent: false,
				// A document behind other windows still has to keep its terminal current.
				backgroundThrottling: false,
				contextIsolation: true,
				// Lets the window draw its own HTML into a canvas, as Chrome does without it from version
				// 157 on: a conversation falls off its Agent's terminal as a sheet with that page on it.
				enableBlinkFeatures: 'CanvasDrawElement',
				nodeIntegration: false,
				preload: options.preloadPath,
				sandbox: true,
				spellcheck: false,
				webSecurity: true,
			},
		});
		this.#window = window;
		if (options.platform !== 'darwin') followPageCaptionColor(window, options.recordEvent);
		const endPageFaults = recordPageFaults(window, options.recordEvent);
		let attachment: DesktopWindowStateAttachment | undefined;
		if (!options.windowHidden) {
			attachment = options.windowStateOwner.attach(window);
			this.#windowStateAttachment = attachment;
			if (launchState.maximized) window.maximize();
			window.once('ready-to-show', () => window.show());
		}
		window.webContents.setWindowOpenHandler(({ url }) => {
			openExternalLink(url);
			return { action: 'deny' };
		});
		window.webContents.on('will-navigate', (event, navigationUrl) => {
			if (!isSameDesktopRendererOrigin(navigationUrl, options.rendererUrl)) event.preventDefault();
		});
		followPageFrames(window.webContents, {
			keepsKey: (input) => this.#document?.fileHost.keepsFrameKey(input) ?? false,
			openLink: openExternalLink,
			pressKey: (input) => this.#document?.fileHost.pressFrameKey(input),
		});
		withholdPageCredentials(window.webContents);
		const webPages = new DesktopWebPages(
			window,
			new WindowContextMenus(window, options.recordEvent),
			openExternalLink,
			options.recordEvent,
		);
		this.#webPages = webPages;
		const endDocumentConnection = this.#serveDocuments(window, webPages);
		options.machines?.setWindow(true);
		options.pagesProcess.follow(webPages);
		followRendererCrashes(window, options.recordEvent, endDocumentConnection);
		const { background, quitVeto } = options;
		if (background !== undefined) window.on('show', () => background.windowShown());
		window.on('close', (event) => {
			if (background !== undefined) {
				// Whatever showed the window, the lifecycle decides its close from what is on screen.
				if (window.isVisible()) background.windowShown();
				if (background.closeRequested()) {
					event.preventDefault();
					quitVeto?.closeSettled();
					hideWindow(window, options.platform);
					return;
				}
			}
			// A close that ends the document waits while its File Bar holds unsaved edits.
			if (quitVeto?.holdClose() === true) event.preventDefault();
		});
		// Logoff and shutdown are never delayed: the close that follows always proceeds.
		const sessionEnding = (): void => {
			background?.sessionEnding();
			quitVeto?.giveWay();
		};
		window.on('query-session-end', sessionEnding);
		window.on('session-end', sessionEnding);
		// A page that stops answering cannot answer a question about a quit either.
		window.on('unresponsive', () => quitVeto?.documentLost());
		window.once('closed', () => {
			options.machines?.setWindow(false);
			background?.windowClosed();
			endDocumentConnection();
			webPages.dispose();
			if (this.#webPages === webPages) this.#webPages = undefined;
			options.pagesProcess.follow(null);
			this.#editsLeft = null;
			quitVeto?.closeSettled();
			quitVeto?.stay();
			endPageFaults();
			attachment?.dispose();
			if (this.#windowStateAttachment === attachment) this.#windowStateAttachment = undefined;
			if (this.#window === window) this.#window = undefined;
		});
		try {
			await window.loadURL(options.rendererUrl.href);
		} catch (error) {
			// A window closed before its first document finished, or a newer document of the same window
			// took that load over; neither is a window that failed to open.
			if (window.isDestroyed() || isSupersededLoad(error)) return;
			throw error;
		}
	}

	/** The place the last Session switch named, for the one document that connects next. */
	#takePlace(): DesktopRelaunchPlace | null {
		const place = this.#nextPlace;
		this.#nextPlace = null;
		return place;
	}

	/**
	 * A document asks once it is listening, and its asking ends what the one it replaced held; a
	 * request that does not parse is dropped, and the window's first such is recorded.
	 * Returns what ends the current document's connection and folder picker.
	 */
	#serveDocuments(window: BrowserWindow, webPages: DesktopWebPages): () => void {
		const options = this.#options;
		let dropRecorded = false;
		let current: DocumentConnection | undefined;
		let requests = 0;
		let everConnected = false;
		const end = (): void => {
			requests += 1;
			current?.relay.close();
			current?.backgroundStatus.close();
			current?.windowUpdate.close();
			current?.machines.close();
			current?.sessions.close();
			current?.notificationClaims.close();
			current?.starHint.close();
			current?.webPages.close();
			current?.fileHost.dispose();
			if (this.#document === current) this.#document = undefined;
			// A folder made for a Project the document never confirmed is reported to the person here.
			current?.folderAcquisition.dispose();
			current = undefined;
		};
		const onRequest = (_event: unknown, value: unknown): void => {
			const document = DesktopServerConnectionDocumentSchema.safeParse(value);
			if (!document.success) {
				if (!dropRecorded) {
					dropRecorded = true;
					options.recordEvent('warning', 'server-connection-request-dropped');
				}
				return;
			}
			end();
			const request = requests;
			const stale = (): boolean => request !== requests || window.isDestroyed();
			const start = (): Promise<ServerStartAnswer> =>
				readServerStartAnswer(
					options.clientExecutable,
					options.sessionArguments(),
					options.clientEnvironment,
				);
			this.#installedShells ??= detectInstalledShells(options.platform, options.clientEnvironment);
			void Promise.all([start(), this.#installedShells])
				.then(async ([started, installedShells]) => {
					if (stale()) return;
					let answer = started;
					// A Session too old for this window to join is restarted onto its version where
					// that keeps every terminal, and the start runs again; a window too old for the
					// Session leaves for the newer version the store names active.
					const recovered = await options.windowUpdate.recoverRefusedStart(answer);
					if (stale() || recovered === 'left') return;
					if (recovered === 'again') {
						answer = await start();
						if (stale()) return;
					}
					const { negotiatedCapabilities, restore, session } = answer;
					const refusal = restore.kind === 'refused' ? restore.refusal : null;
					if (!everConnected && options.exitsOnFirstStartAnswer(refusal)) return;
					const installedOnOpening = await options.windowUpdate.installedOnOpening();
					if (stale()) return;
					current = this.#connect(window, webPages, {
						bootstrap: {
							applicationVersion: options.applicationVersion,
							// A later document follows a person's own actions; an empty Session may be what they chose.
							automaticWorkspaceAllowed: !everConnected && restore.kind === 'intact',
							checkoutName: options.checkoutName,
							defaultDirectory: options.homeFolder,
							distribution: options.distribution,
							installedOnOpening,
							installedShells,
							loginShellAvailable: options.platform !== 'win32',
							// The relay's own handshake joins the same Server with the same Client, so it
							// negotiates the names this start reported.
							negotiatedCapabilities:
								negotiatedCapabilities.length === 0 ? null : [...negotiatedCapabilities],
							quitAllAvailable: options.background !== undefined,
							relaunchPlace: everConnected ? this.#takePlace() : options.relaunchPlace,
							sessionName: session,
							sessionRefusal: refusal,
							terminalHostName: hostname(),
							windowUpdatesOffered: options.windowUpdate.offersUpdates,
						},
						document: document.data,
					});
					this.#document = current;
					everConnected = true;
					if (session === null) {
						// A failed start has no relay whose end would end the page's connection and begin the
						// wait for a Server, so both happen here.
						current.relay.close();
						this.#awaitServer(window, current, refusal === null ? 'failed' : 'refused');
					}
					// A Session older than this window moves onto its version by itself; its restart
					// ends this connection, and the window loads again once the new Server serves.
					void options.windowUpdate.moveSession(answer);
				})
				.catch(() => {
					// This document gets no connection and a reload asks again; the window and Main go on.
					options.recordEvent('error', 'document-connection-failed');
				});
		};
		window.webContents.ipc.on(
			DESKTOP_SERVER_CONNECTION_REQUEST_IPC_CHANNEL,
			containListenerFault(
				options.recordEvent,
				'ipc-server-connection-request',
				onRequest,
				undefined,
			),
		);
		return end;
	}

	/**
	 * The document's Server ended its connection. For `DESKTOP_SESSION_REJOIN_MILLISECONDS` Main reads
	 * the Session, starting nothing, and reloads the window once a Server serves it again: the one a
	 * restart handed it to, or one someone started. A Session the automatic update ended to run a
	 * newer installed version is started again, by that version's window when it joins, as a click on
	 * Update does; by this window where its page holds unsaved edits or a web page asks before it is
	 * left, which a reload keeps, that window would not, and nobody is asked about. So is one whose
	 * Server ended without a stop while its programs run on, once per loss and at most `REVIVALS`
	 * times in a while; after a start of its own that failed, the window leaves the next one to the
	 * person. Edits the page cannot leave to its next document hold the reload back. A person's stop leaves the window Disconnected; the Server a stop is still ending counts as
	 * none, because the reload would start the Session again behind it. So does one that refused this
	 * document's start, because it would refuse the next one too. A newer document, which a person's
	 * Reconnect loads, ends the wait.
	 */
	async #rejoin(
		window: BrowserWindow,
		document: DocumentConnection,
		start: DocumentStart,
	): Promise<void> {
		const options = this.#options;
		let refusing = start === 'refused';
		let interruptedSince: number | undefined;
		const until = Date.now() + DESKTOP_SESSION_REJOIN_MILLISECONDS;
		const current = (): boolean => !window.isDestroyed() && this.#document === document;
		while (current() && Date.now() < until) {
			const state = await readServerState(
				options.clientExecutable,
				options.sessionArguments(),
				options.clientEnvironment,
			);
			if (!current()) return;
			if (state !== 'running') refusing = false;
			if (state !== 'interrupted') interruptedSince = undefined;
			else interruptedSince ??= Date.now();
			const revive =
				start === 'connected' &&
				interruptedSince !== undefined &&
				Date.now() - interruptedSince >= INTERRUPTED_MILLISECONDS &&
				this.#mayRevive();
			const startable = state === 'moved' || revive;
			if (startable && !document.fileHost.unsaved && !this.pagesAsk) {
				const update = options.windowUpdate;
				if (await update.switchIfOffered(() => update.askPlace(), false)) return;
			}
			// A switch that restarted the Session relaunches this window itself, or waits; the reload
			// follows only once it settled without leaving.
			const served = startable || (state === 'running' && !refusing);
			if (served && !options.windowUpdate.checking) {
				const proceed = await document.fileHost.askReload();
				if (!current()) return;
				if (proceed && !options.windowUpdate.checking) {
					if (revive) this.#revivals = [...this.#revivals, Date.now()];
					window.webContents.reload();
					return;
				}
			}
			await new Promise((resolve) => setTimeout(resolve, REJOIN_READ_INTERVAL_MILLISECONDS));
		}
	}

	/** Whether the window may start a Session whose Server ended without a stop by itself now. */
	#mayRevive(): boolean {
		const since = Date.now() - REVIVAL_WINDOW_MILLISECONDS;
		this.#revivals = this.#revivals.filter((started) => started > since);
		return this.#revivals.length < REVIVALS;
	}

	/** Waits for a Server on behalf of a document that lost its connection, or that got none. */
	#awaitServer(
		window: BrowserWindow,
		document: DocumentConnection,
		start: DocumentStart = 'connected',
	): void {
		void this.#rejoin(window, document, start).catch(() => {
			this.#options.recordEvent('error', 'session-rejoin-failed');
		});
	}

	/** VS Code's dialog for a download: it starts where the last one went, else where downloads go. */
	async #chooseDownload(
		window: BrowserWindow,
		{ button, name, title }: Parameters<DesktopFileHostRuntime['chooseDownload']>[0],
	): Promise<string | null> {
		const folder = this.#downloadFolder ?? app.getPath('downloads');
		const { canceled, filePath } = await dialog.showSaveDialog(window, {
			buttonLabel: button,
			defaultPath: admitsFileName(name) ? join(folder, name) : folder,
			properties: ['createDirectory', 'showOverwriteConfirmation'],
			title,
		});
		if (canceled || filePath === '') return null;
		this.#downloadFolder = dirname(filePath);
		return filePath;
	}

	/**
	 * Connects one document; what a failure had already started is ended before it rethrows. A start
	 * that failed names no Session, and its document gets no relay: `server connect` starts a Session
	 * too, and the page would run one whose name and capabilities it was never told.
	 */
	#connect(
		window: BrowserWindow,
		webPages: DesktopWebPages,
		reply: DesktopServerConnectionReply,
	): DocumentConnection {
		const options = this.#options;
		const sessionArguments = options.sessionArguments();
		const session = sessionArguments.join(' ');
		const connection = new MessageChannelMain();
		const folders = new MessageChannelMain();
		const backgroundStatus = new MessageChannelMain();
		const windowUpdate = new MessageChannelMain();
		const machines = new MessageChannelMain();
		const sessions = new MessageChannelMain();
		const files = new MessageChannelMain();
		const claims = new MessageChannelMain();
		const pages = new MessageChannelMain();
		const starHint = new MessageChannelMain();
		let lost = (): void => undefined;
		const relay =
			reply.bootstrap.sessionName === null
				? { close: () => connection.port1.close() }
				: new ServerConnectionRelay(
						spawn(options.clientExecutable, [...sessionArguments, 'server', 'connect'], {
							env: options.clientEnvironment,
							stdio: ['pipe', 'pipe', 'inherit'],
							windowsHide: true,
						}),
						connection.port1,
						options.recordEvent,
						() => lost(),
					);
		const folderAcquisition = new DesktopProjectFolderAcquisitionBroker(
			folders.port1,
			new DesktopProjectFolderAcquisitionRuntime(window),
		);
		const fileHost = new DesktopFileHostBroker(files.port1, {
			chooseDownload: (request) => this.#chooseDownload(window, request),
			editsLeft: (edits) => {
				this.#editsLeft = edits === null ? null : { edits, session };
			},
			editsTaken: () => {
				this.#editsLeft = null;
			},
			ended: () => options.quitVeto?.documentLost(),
			focusWindow: () => this.focusWindow(),
			openFiles: (defaultPath) => showOpenFilesDialog(window, defaultPath),
			quitAnswered: (quitId, proceed) => options.quitVeto?.answered(quitId, proceed),
			reveal: (path) => shell.showItemInFolder(path),
			// VS Code's Save As for a local file: the system's dialog, modal to the window.
			saveAs: async (defaultPath) => {
				const { canceled, filePath } = await dialog.showSaveDialog(window, { defaultPath });
				return canceled || filePath === '' ? null : filePath;
			},
		});
		let backgroundStatusPort: DesktopBackgroundStatusPort | undefined;
		let notificationClaimsPort: { close(): void } | undefined;
		let windowUpdatePort: { close(): void } | undefined;
		let machinesAttachment: DesktopMachinesAttachment | undefined;
		let sessionsAttachment: DesktopSessionsAttachment | undefined;
		let starHintPort: { close(): void } | undefined;
		let webPagesAttachment: { close(): void } | undefined;
		try {
			folderAcquisition.start();
			fileHost.start();
			if (this.#editsLeft?.session === session) fileHost.returnEdits(this.#editsLeft.edits);
			backgroundStatusPort = serveDesktopBackgroundStatus(
				backgroundStatus.port1,
				containBackgroundSink(options.background, options.recordEvent),
				options.recordEvent,
			);
			windowUpdatePort = options.windowUpdate.serve(windowUpdate.port1, windowFocus(window));
			notificationClaimsPort = serveDesktopNotificationClaims(
				claims.port1,
				options.notificationClaims,
				options.recordEvent,
			);
			starHintPort = serveDesktopStarHint(
				starHint.port1,
				(step) => runStarHintStep(options.clientExecutable, options.clientEnvironment, step),
				options.recordEvent,
			);
			if (options.machines === undefined) {
				machines.port1.close();
				machinesAttachment = { close: () => undefined };
			} else {
				machinesAttachment = options.machines.attach(reply.document, machines.port1);
			}
			if (options.sessions === undefined) {
				sessions.port1.close();
				sessionsAttachment = { close: () => undefined };
			} else {
				sessionsAttachment = options.sessions.attach(reply.document, sessions.port1);
			}
			// Pages belong to the Session, whose name keeps their logins apart, and only a Session that
			// carries them shows any; a document of another closes every page the window holds.
			const { negotiatedCapabilities, sessionName } = reply.bootstrap;
			if (negotiatedCapabilities?.includes(WEB_PAGES_CAPABILITY) === true && sessionName !== null) {
				webPagesAttachment = webPages.attach(pages.port1, sessionName);
			} else {
				pages.port1.close();
				webPages.release();
				webPagesAttachment = { close: () => undefined };
			}
			const pagePorts: Readonly<Record<DesktopServerConnectionPortRole, MessagePortMain>> = {
				'background-status': backgroundStatus.port2,
				'file-host': files.port2,
				machines: machines.port2,
				'notification-claims': claims.port2,
				'project-folder-acquisition': folders.port2,
				'server-connection': connection.port2,
				sessions: sessions.port2,
				'star-hint': starHint.port2,
				'web-pages': pages.port2,
				'window-update': windowUpdate.port2,
			};
			window.webContents.postMessage(
				DESKTOP_SERVER_CONNECTION_IPC_CHANNEL,
				reply,
				DESKTOP_SERVER_CONNECTION_PORT_ROLES.map((role) => pagePorts[role]),
			);
		} catch (error) {
			relay.close();
			backgroundStatusPort?.close();
			windowUpdatePort?.close();
			notificationClaimsPort?.close();
			starHintPort?.close();
			machinesAttachment?.close();
			sessionsAttachment?.close();
			webPagesAttachment?.close();
			folderAcquisition.dispose();
			fileHost.dispose();
			throw error;
		}
		const document: DocumentConnection = {
			backgroundStatus: backgroundStatusPort,
			document: reply.document,
			fileHost,
			folderAcquisition,
			machines: machinesAttachment,
			notificationClaims: notificationClaimsPort,
			relay,
			sessions: sessionsAttachment,
			starHint: starHintPort,
			webPages: webPagesAttachment,
			windowUpdate: windowUpdatePort,
		};
		lost = () => this.#awaitServer(window, document);
		return document;
	}
}
