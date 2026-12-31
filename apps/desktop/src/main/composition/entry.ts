/**
 * The Desktop application as a Server Client: one window whose document holds one Client connection
 * through an `orchbee server connect` relay.
 */
import { spawn } from 'node:child_process';
import { statSync } from 'node:fs';
import path from 'node:path';

import {
	createOrchbeeIntl,
	desktopDiagnosticsMessages,
	desktopWindowMessages,
	type IntlShape,
	registerOrchbeeCatalogs,
	resolveOrchbeeLocale,
	sessionPathRefusalMessages,
	sessionSwitcherMessages,
} from '@orchbee/i18n';
import { additionalOrchbeeCatalogs } from '@orchbee/i18n/additional-locales';
import type { DesktopRelaunchPlace } from '@orchbee/desktop-client-protocol';
import { app, dialog, net, powerMonitor, protocol } from 'electron';

import { DesktopDevelopmentRestartRequestSchema } from '../../development';
import { resolveDesktopCheckoutName, resolveDesktopSessionName } from '../../distribution';
import { installDesktopApplicationMenu } from '../application-menu';
import {
	DesktopBackgroundRuntime,
	DesktopBackgroundTray,
	FileDesktopTrayRecord,
} from '../background-tray';
import {
	containListenerFault,
	containMainProcessFaults,
	DesktopDiagnosticLog,
	DesktopDiagnosticsActions,
	DesktopDiagnosticsRuntime,
	type DesktopDiagnosticRecorder,
} from '../diagnostics';
import { DesktopQuitVeto } from '../file-host';
import { DesktopNotificationClaims } from '../notification-claims';
import {
	DESKTOP_RENDERER_URL,
	installDesktopRendererScheme,
	isPermittedDesktopRendererUrl,
	registerDesktopRendererScheme,
} from '../desktop-renderer-protocol';
import {
	DesktopSecureKeyboardEntry,
	DesktopSecureKeyboardEntryActions,
} from '../secure-keyboard-entry';
import {
	readServerStartAnswer,
	readServerState,
	readServerStopStatus,
	readSessionMoves,
	readSessionVersion,
	restartForUpdate,
} from '../server-connection';
import { createUpgradeBackup } from '../upgrade-backup';
import { DesktopWindowActions } from '../window-actions';
import {
	DesktopWindowStateOwner,
	type DesktopWindowStateRecordReporter,
	FileDesktopWindowStateStore,
} from '../window-state';
import {
	DesktopWindowUpdate,
	discardSetupLaunch,
	FileDesktopUpdateRecord,
	givesWayToReplacedVersion,
	installOnOpening,
	installReadyVersion,
	isRelaunched,
	locateStopClient,
	locateWindowDesktopRoot,
	openStopConsole,
	openWaitingVersion,
	readFallbackFromVersion,
	readReleaseStore,
	readRelaunchPlace,
	relaunchWindow,
	resolvePosixReleaseStoreRoot,
	startPreparingLauncher,
	takeRelaunchAnnouncement,
	takeSetupLaunch,
	UpdatingWindow,
	watchReleaseStore,
	windowVersionResources,
} from '../window-update';
import { DesktopMachinesProcess, machineEnvironment } from '../remote-machines';
import { DesktopPagesProcess, removeDiscardedPartitions } from '../web-pages';
import { DesktopSessionsProcess, FileDesktopSessionRecord } from '../session-switcher';
import { createDesktopFolder } from './createDesktopFolder';
import {
	DesktopDataRootNotPrepared,
	DesktopDataRootUnresolved,
	DesktopFolderNotCreated,
} from './data-root-failures';
import { DesktopDataRootRefusal } from './data-root-version-record';
import { HOME_OVERRIDE_VARIABLE, resolveDesktopHome } from './desktop-home';
import { DesktopServerClientApplication } from './DesktopServerClientApplication';
import { isPackagedDesktop } from './isPackagedDesktop';
import { type DesktopDataRoot, prepareDesktopDataRoot } from './prepareDesktopDataRoot';
import { resolveDesktopApplicationDistribution } from './resolveDesktopApplicationDistribution';

const CLIENT_EXECUTABLE_ENVIRONMENT_KEY = 'ORCHBEE_DESKTOP_CLIENT_EXECUTABLE';
const DEBUG_PORT_ENVIRONMENT_KEY = 'ORCHBEE_DESKTOP_DEBUG_PORT';
const RENDERER_ROOT_ENVIRONMENT_KEY = 'ORCHBEE_DESKTOP_RENDERER_ROOT';
const RENDERER_URL_ENVIRONMENT_KEY = 'ORCHBEE_DESKTOP_RENDERER_URL';
const SESSION_ENVIRONMENT_KEY = 'ORCHBEE_DESKTOP_SESSION';
/** What a release's Client reads for its Session, as the CLI does: a terminal's own, or the named one. */
const CLIENT_SESSION_ENVIRONMENT_KEYS = ['ORCHBEE_RUNTIME_SCOPE', 'ORCHBEE_SESSION'] as const;
/** The Session every computer has, which a release window joins unless something names another. */
const DEFAULT_SESSION = 'default';
/**
 * How long a launch waits for the Sessions' list to confirm the Session the window last showed; the
 * first list usually comes within tens of milliseconds.
 */
const REMEMBERED_SESSION_WAIT_MILLISECONDS = 2_000;
/** How long a start stays silent before a small window says that it installs a version. */
const SILENT_UPDATE_MILLISECONDS = 1_000;
const WINDOW_HIDDEN_ENVIRONMENT_KEY = 'ORCHBEE_DESKTOP_WINDOW_HIDDEN';
/** What the Windows taskbar's Save Diagnostic Bundle task starts Orchbee with. */
const SAVE_DIAGNOSTIC_BUNDLE_SWITCH = '--save-diagnostic-bundle';
/**
 * How long after startup Main runs `--tend-window-store` so any replaced window version or
 * moved-aside launcher has finished exiting and released its files.
 */
const WINDOW_STORE_TEND_DELAY_MILLISECONDS = 15_000;
// Cross-runtime contract: search for `packaged-desktop-resources` before changing these values.
const PACKAGED_COHORT_DIRECTORY = 'cohort';
const PACKAGED_RENDERER_DIRECTORY = 'dist';
const PACKAGED_TRAY_ICON_DIRECTORY = 'tray';

// First, before anything that can throw: see `failStart`, which speaks the system's language.
registerOrchbeeCatalogs(additionalOrchbeeCatalogs);
process.on('uncaughtException', failStart);
const launchedAt = performance.now();
// Before anything starts a process, so none inherits the launcher protocol variable.
const relaunchAnnounced = takeRelaunchAnnouncement(process.env, process.ppid);
const packaged = isPackagedDesktop(process);
/**
 * This window's product version. Electron's default app, which loads every development entry,
 * reports Electron's own version, so development takes the version this package was built with.
 */
const ownVersion = packaged ? app.getVersion() : ORCHBEE_DESKTOP_PACKAGE_VERSION;
registerDesktopRendererScheme(protocol);
const distribution = resolveDesktopApplicationDistribution({
	applicationPath: app.getAppPath(),
	environment: process.env,
	packaged,
	platform: process.platform,
});
/**
 * Development and test builds take a Session name, a hidden window and a DevTools port from the
 * environment for automation; a packaged release ignores all three, so `ORCHBEE_SESSION` stays its
 * public Session choice and no release opens a debugging port.
 */
const automationEnvironment: NodeJS.ProcessEnv =
	packaged && distribution.dataScope.kind === 'release' ? {} : process.env;
const windowHidden = automationEnvironment[WINDOW_HIDDEN_ENVIRONMENT_KEY] !== undefined;
const debugPort = readDebugPort(automationEnvironment[DEBUG_PORT_ENVIRONMENT_KEY]);
// Chromium listens on the loopback interface only; port 0 takes a free port and writes it to
// `DevToolsActivePort` in the Electron folder.
if (debugPort !== null) app.commandLine.appendSwitch('remote-debugging-port', debugPort);
// A page's DNS prefetch resolves names on this computer past any proxy, which would leak the names a
// page of a remote machine uses here. Electron has no setting for it, and Blink's applies to every
// page alike, so no page prefetches. Preconnects stay as Electron leaves them: they open nothing.
app.commandLine.appendSwitch('blink-settings', 'dnsPrefetchingEnabled=false');
/**
 * The store's `desktop` folder, never for a development build: on Windows and Linux when this window
 * runs from `desktop\versions\<its own version>\`, whose window entry starts whichever window version
 * is active; on macOS when it runs from an application bundle outside the store, and on Linux from
 * anywhere outside the store, as the AppImage and the Debian package do.
 */
const windowDesktopRoot = locateWindowDesktopRoot({
	development: !packaged || distribution.dataScope.kind === 'development',
	executablePath: process.execPath,
	ownVersion,
	platform: process.platform,
	storeRoot:
		process.platform === 'win32'
			? null
			: resolvePosixReleaseStoreRoot(process.env, distribution.artifactStem),
});
/** The version whose window did not open, so that the window launcher started this one; or null. */
const fallbackFrom = readFallbackFromVersion(process.argv);
/** What starts this window's program: the Windows window entry when there is one, else the program. */
const windowStartProgram =
	windowDesktopRoot === null || process.platform !== 'win32'
		? process.execPath
		: path.join(windowDesktopRoot, path.basename(process.execPath));
app.setName(distribution.applicationName);
// The installer's Start menu shortcut carries the same identity, so Windows groups the window,
// its taskbar button, its Jump List and its notifications under that shortcut; a checkout's
// Electron has no shortcut of its own and keeps Electron's identity.
if (process.platform === 'win32' && packaged) {
	app.setAppUserModelId(distribution.bundleIdentifier);
}
const dataRoot = prepareOrRefuseDesktopDataRoot();
// Read once the data root exists, since the Client creates a missing home with the root below it.
const homeFolder = resolveHomeFolder();
app.setPath('userData', dataRoot.electronDirectory);
const recordEvent: DesktopDiagnosticRecorder = new DesktopDiagnosticLog(
	dataRoot.logDirectory,
).recorder();

/**
 * The person's home folder as the bundled Client reads it, where new terminals start and the
 * Client's helpers run. Electron's home folder ignores `USERPROFILE`, so it stands in only while
 * the Client's home names no existing folder: beside a set `ORCHBEE_HOME`, or before the first
 * start has created the data root below it. Cross-runtime contract: search for `data-root-home`.
 */
function resolveHomeFolder(): string {
	const home = resolveDesktopHome(process.env, process.platform);
	return home !== null && isFolder(home) ? home : app.getPath('home');
}

function isFolder(folder: string): boolean {
	try {
		return statSync(folder).isDirectory();
	} catch {
		return false;
	}
}

/**
 * Until the entry has registered everything, a throw that nothing handled ends the start in the
 * Desktop's own words instead of Electron's dialog, which shows the raw exception. The exception
 * goes only to standard error, because the diagnostic log may not exist yet.
 */
function failStart(error: unknown): void {
	console.error('Orchbee Desktop could not start.', error);
	showStartFailed();
	app.exit(1);
}

/** Says that Orchbee couldn't start, and waits until the person closes the dialog. */
function showStartFailed(): void {
	const intl = createOrchbeeIntl(resolveOrchbeeLocale(app.getPreferredSystemLanguages()));
	dialog.showErrorBox(
		intl.formatMessage(desktopWindowMessages.startFailedTitle),
		intl.formatMessage(desktopWindowMessages.startFailed),
	);
}

/**
 * Prepares the data root, or, when it cannot, explains why and exits before anything reads or
 * writes it: a layout this version cannot open, an item the bundled Client refused, a variable that
 * holds no path the Client takes, or any other failure, which says only that the folder could not
 * be set up.
 */
function prepareOrRefuseDesktopDataRoot(): DesktopDataRoot {
	try {
		return prepareDesktopDataRoot(
			{
				applicationVersion: ownVersion,
				distribution,
				environment: process.env,
				platform: process.platform,
			},
			(root) =>
				createDesktopFolder(
					{
						environment: resolveClientEnvironment(),
						executable: resolveClientExecutable(),
						platform: process.platform,
						workingDirectory: resolveHomeFolder(),
					},
					root,
				),
		);
	} catch (error: unknown) {
		if (
			!(
				error instanceof DesktopDataRootRefusal ||
				error instanceof DesktopDataRootUnresolved ||
				error instanceof DesktopDataRootNotPrepared ||
				error instanceof DesktopFolderNotCreated
			)
		) {
			throw error;
		}
		if (error instanceof DesktopDataRootNotPrepared) {
			console.error('Orchbee Desktop could not set up its data folder.', error);
		}
		const intl = createOrchbeeIntl(resolveOrchbeeLocale(app.getPreferredSystemLanguages()));
		dialog.showErrorBox(
			intl.formatMessage(desktopWindowMessages.dataFolderRefused),
			describeDataFolderRefusal(intl, error),
		);
		app.exit(1);
		throw error;
	}
}

/**
 * Why the data root will not open: a layout this version cannot read, the item the bundled Client
 * refused, in the words the TUI and CLI use, or the variable that holds no path the Client takes,
 * with an example of one this system takes.
 */
function describeDataFolderRefusal(
	intl: IntlShape,
	error:
		| DesktopDataRootNotPrepared
		| DesktopDataRootRefusal
		| DesktopDataRootUnresolved
		| DesktopFolderNotCreated,
): string {
	if (error instanceof DesktopDataRootUnresolved) {
		const system = messageSystem(process.platform);
		return error.variable === HOME_OVERRIDE_VARIABLE
			? intl.formatMessage(desktopWindowMessages.dataFolderVariableInvalid, { system })
			: intl.formatMessage(desktopWindowMessages.homeVariableInvalid, {
					system,
					variable: error.variable,
				});
	}
	if (error instanceof DesktopDataRootNotPrepared) {
		return intl.formatMessage(desktopWindowMessages.dataFolderNotCreated, { root: error.root });
	}
	if (error instanceof DesktopFolderNotCreated) {
		if (error.refusal === undefined) {
			return intl.formatMessage(desktopWindowMessages.dataFolderNotCreated, { root: error.root });
		}
		return intl.formatMessage(sessionPathRefusalMessages[error.refusal.cause], {
			// A dialog holds plain text, so a command is quoted as the CLI quotes it.
			command: (chunks) => `"${chunks.join('')}"`,
			path: error.refusal.path,
			system: error.refusal.system,
		});
	}
	if (error.layout === undefined) {
		return intl.formatMessage(desktopWindowMessages.dataFolderUnreadable, {
			record: error.recordPath,
			root: error.root,
		});
	}
	if (error.newestVersion === undefined) {
		return intl.formatMessage(desktopWindowMessages.dataFolderLayoutNewerUnnamed, {
			root: error.root,
		});
	}
	return intl.formatMessage(desktopWindowMessages.dataFolderLayoutNewer, {
		root: error.root,
		version: error.newestVersion,
	});
}

/** The system a refusal's examples are for, as a message's `system` choice names it. */
function messageSystem(platform: NodeJS.Platform): 'linux' | 'macos' | 'windows' {
	if (platform === 'win32') return 'windows';
	return platform === 'darwin' ? 'macos' : 'linux';
}

/** Shows and logs, once, that the window placement record is one this version cannot use. */
const reportWindowStateRecord: DesktopWindowStateRecordReporter = (problem, version) => {
	if (problem === 'newer-format') {
		recordEvent('warning', 'record-unusable', {
			problem: 'newer-format',
			record: 'desktop-window',
			version,
		});
	} else {
		recordEvent('warning', 'record-unusable', {
			problem: 'not-updated',
			record: 'desktop-window',
			version,
		});
	}
	const intl = createOrchbeeIntl(resolveOrchbeeLocale(app.getPreferredSystemLanguages()));
	void dialog
		.showMessageBox({
			buttons: [intl.formatMessage(desktopWindowMessages.recordNoticeClose)],
			message: intl.formatMessage(
				problem === 'newer-format'
					? desktopWindowMessages.placementNewer
					: desktopWindowMessages.placementNotUpdated,
			),
			type: 'info',
		})
		.catch(() => undefined);
};

/**
 * What `orchbee` runs under: Desktop's own environment. The natives are compiled with the profile's
 * stem and derive the same data root, and an inherited `ORCHBEE_HOME` names it for both, so a
 * Session it starts keeps this root's configuration and preferences rather than another
 * environment's.
 */
function resolveClientEnvironment(): NodeJS.ProcessEnv {
	return process.env;
}

function requiredEnvironment(key: string): string {
	const value = process.env[key];
	if (value === undefined || value.length === 0) throw new Error(`${key} is required.`);
	return value;
}

/** The DevTools port a value names: 0, or 1024 to 65535; null for anything else. */
function readDebugPort(value: string | undefined): string | null {
	if (value === undefined || !/^\d{1,5}$/u.test(value)) return null;
	const port = Number(value);
	return port === 0 || (port >= 1024 && port <= 65_535) ? String(port) : null;
}

/** The bundled cohort's Client, or in a checkout the one its development runtime staged. */
function resolveClientExecutable(): string {
	if (!packaged) return requiredEnvironment(CLIENT_EXECUTABLE_ENVIRONMENT_KEY);
	const stem = distribution.artifactStem;
	return path.join(
		process.resourcesPath,
		PACKAGED_COHORT_DIRECTORY,
		process.platform === 'win32' ? `${stem}.exe` : stem,
	);
}

/**
 * Starts `program` outside this process's Job, so it outlives this process; resolves whether it
 * started.
 */
function startDetached(
	program: string,
	argumentsList: readonly string[],
	workingDirectory: string,
): Promise<boolean> {
	return new Promise((resolve) => {
		const child = spawn(program, argumentsList, {
			cwd: workingDirectory,
			detached: true,
			env: process.env,
			stdio: 'ignore',
		});
		child.once('error', () => resolve(false));
		child.once('spawn', () => {
			child.unref();
			resolve(true);
		});
	});
}

/** The bundled cohort of window version `version` in the window store `desktopRoot`. */
function windowVersionCohort(desktopRoot: string, version: string): string {
	return path.join(
		windowVersionResources({
			applicationName: distribution.applicationName,
			desktopRoot,
			platform: process.platform,
			version,
		}),
		PACKAGED_COHORT_DIRECTORY,
	);
}

/**
 * Leaves for the window of `version` at `place`, through the window launcher that `startLauncher`
 * starts: `quit` ends this process once it has. False, with nothing changed, when it cannot be
 * started.
 */
async function relaunchInto(
	version: string,
	place: DesktopRelaunchPlace | null,
	startLauncher = startDetached,
	quit = () => app.quit(),
): Promise<boolean> {
	if (windowDesktopRoot === null) return false;
	const started = await relaunchWindow({
		desktopRoot: windowDesktopRoot,
		executablePath: process.execPath,
		place,
		platform: process.platform,
		processId: process.pid,
		quit,
		start: startLauncher,
		versionLauncher:
			process.platform === 'darwin'
				? path.join(
						windowVersionCohort(windowDesktopRoot, version),
						`${distribution.artifactStem}-desktop-launcher`,
					)
				: null,
	});
	if (started) recordEvent('info', 'window-relaunch-started');
	else recordEvent('error', 'window-relaunch-failed');
	return started;
}

/**
 * Whether a person opens Orchbee with this start, which is what installs a version that waits: not
 * a start the window launcher makes for a window's relaunch or after one that failed, nor the
 * taskbar's Save Diagnostic Bundle task, which this version serves. Releases up to 0.1.0-beta.37
 * mark a relaunch only by the place it opens at.
 */
function opensOrchbee(): boolean {
	return (
		!isRelaunched(process.argv) &&
		fallbackFrom === null &&
		readRelaunchPlace(process.argv) === null &&
		!process.argv.includes(SAVE_DIAGNOSTIC_BUNDLE_SWITCH)
	);
}

/**
 * Before there is a window: opens the version that waits in the release store, or that the store
 * made active without this application, in place of this one, and settles whether this process
 * leaves for it. A small window says so once that takes long. A version whose window cannot be
 * started is recorded, so that Update offers it and no later opening tries it.
 */
async function leaveForWaitingVersion(): Promise<boolean> {
	const desktopRoot = windowDesktopRoot;
	if (desktopRoot === null || !opensOrchbee()) return false;
	let saying: UpdatingWindow | undefined;
	const left = await openWaitingVersion({
		failed: await updateRecord.readFailed(),
		install: (begun) =>
			installOnOpening(resolveClientExecutable(), resolveClientEnvironment(), begun),
		ownVersion,
		readStore: () => readReleaseStore(desktopRoot, ownVersion),
		say: (version) => {
			if (windowHidden) return;
			const locale = resolveOrchbeeLocale(app.getPreferredSystemLanguages());
			saying ??= new UpdatingWindow(
				{
					icon: resolveLinuxWindowIcon(),
					language: locale,
					text: createOrchbeeIntl(locale).formatMessage(desktopWindowMessages.updating, {
						version,
					}),
				},
				Math.max(0, SILENT_UPDATE_MILLISECONDS - (performance.now() - launchedAt)),
			);
		},
		switchTo: async (version) => {
			const started = await relaunchInto(
				version,
				null,
				// The macOS launcher first copies the application; what says so stays until then.
				process.platform === 'darwin' ? startPreparingLauncher : startDetached,
				() => {
					saying?.close();
					app.quit();
				},
			);
			if (!started) await updateRecord.writeFailed(version);
			return started;
		},
	}).catch(() => false);
	if (!left) saying?.close();
	return left;
}

/**
 * The window's update: the release store's records, followed only by a window that runs from the
 * store's window layout (`windowDesktopRoot`) and never by a development build. A click installs
 * the ready version through the Client of the store's active runtime version, in the store root
 * that holds `desktop`. The join check runs a window version's bundled Client with this window's
 * Session arguments and environment; a version that joins starts through the window launcher at the
 * place the asking document shows, and this window then quits as Quit Orchbee does. Unsaved edits
 * hold a switch nobody clicked for. A Session too old to join is stopped through the store's Client
 * of its version, in a console window that has Main's environment and the window's Session
 * arguments, and this window's own Client reads whether it stopped. `failed` is the version whose
 * window did not open, which waits for a click.
 */
function createWindowUpdate(failed: string | null): DesktopWindowUpdate {
	const desktopRoot = windowDesktopRoot;
	const stem = distribution.artifactStem;
	const clientName = process.platform === 'win32' ? `${stem}.exe` : stem;
	return new DesktopWindowUpdate({
		askToLeave,
		desktopRoot,
		failed,
		// A web page that asked before it was left holds a switch nobody pressed, as unsaved edits do.
		holdsEdits: () => (application?.unsavedEdits ?? false) || (application?.pagesAsk ?? false),
		installReady: (activeVersion, version) =>
			desktopRoot === null
				? Promise.resolve(false)
				: installReadyVersion(
						path.join(path.dirname(desktopRoot), 'versions', activeVersion, clientName),
						version,
						resolveClientEnvironment(),
					),
		leaveUnasked: () => quitVeto?.leaveUnasked() ?? Promise.resolve(true),
		onJoinable: (version, place) => relaunchInto(version, place),
		olderSessionStop: {
			locateClient: (version) =>
				desktopRoot === null
					? Promise.resolve(null)
					: locateStopClient({ clientName, desktopRoot, platform: process.platform, version }),
			openConsole: (program) => {
				const intl = createOrchbeeIntl(resolveOrchbeeLocale(app.getPreferredSystemLanguages()));
				return openStopConsole({
					closeHint: intl.formatMessage(desktopWindowMessages.olderSessionConsoleClose, {
						system: process.platform === 'darwin' ? 'macos' : 'linux',
					}),
					environment: resolveClientEnvironment(),
					platform: process.platform,
					program,
					sessionArguments: sessionArguments(),
					title: distribution.applicationName,
				});
			},
			readEnded: async () => {
				const state = await readServerState(
					resolveClientExecutable(),
					sessionArguments(),
					resolveClientEnvironment(),
				);
				return state === 'absent' || state === 'interrupted' || state === 'moved';
			},
		},
		ownVersion,
		readSessionMoves: () =>
			readSessionMoves(resolveClientExecutable(), sessionArguments(), resolveClientEnvironment()),
		readSessionVersion: () =>
			readSessionVersion(resolveClientExecutable(), sessionArguments(), resolveClientEnvironment()),
		readStore: (root) => readReleaseStore(root, ownVersion),
		recordEvent,
		restartForVersion: (root, version, request, onMachines) =>
			restartForUpdate(
				path.join(windowVersionCohort(root, version), clientName),
				sessionArguments(),
				resolveClientEnvironment(),
				request,
				onMachines,
			),
		restartSession: (request, onMachines) =>
			restartForUpdate(
				resolveClientExecutable(),
				sessionArguments(),
				resolveClientEnvironment(),
				request,
				onMachines,
			),
		startVersionClient: (root, version) =>
			readServerStartAnswer(
				path.join(windowVersionCohort(root, version), clientName),
				sessionArguments(),
				resolveClientEnvironment(),
			),
		stay,
		// A window started hidden has no background runtime and stops nothing.
		stopSession: () => background?.stopSession() ?? Promise.resolve(false),
		watchStore: watchReleaseStore,
	});
}

/**
 * The Linux window icon: the package's menu icon, or in a checkout the brand's; null elsewhere.
 */
function resolveLinuxWindowIcon(): string | null {
	if (process.platform !== 'linux') return null;
	if (packaged || distribution.dataScope.kind !== 'development') {
		return path.join(process.resourcesPath, 'linux', 'icons', '256x256.png');
	}
	return path.join(
		distribution.dataScope.sourceRoot,
		'resources',
		'brand',
		'png',
		'icon',
		'orchbee-icon-256.png',
	);
}

/**
 * The icons of the notification area, the menu bar or the panel: the package's copy, or in a
 * checkout the generated brand assets, `.ico` files on Windows, template PNGs on macOS and PNGs on
 * Linux.
 */
function resolveTrayIconDirectory(): string {
	if (packaged || distribution.dataScope.kind !== 'development') {
		return path.join(process.resourcesPath, PACKAGED_TRAY_ICON_DIRECTORY);
	}
	const brand = path.join(distribution.dataScope.sourceRoot, 'resources', 'brand');
	if (process.platform === 'darwin') return path.join(brand, 'png', 'tray');
	if (process.platform === 'linux') return path.join(brand, 'png', 'linux', 'tray');
	return path.join(brand, 'ico', 'tray');
}

/**
 * Desktop's icon, from start until quit: in the notification area on Windows, the menu bar on macOS
 * and the panel on Linux. Closing the window while terminals run keeps Desktop running behind it,
 * and on macOS in the Dock whatever runs. A window started hidden for automation keeps no icon.
 */
async function createBackground(): Promise<DesktopBackgroundRuntime | undefined> {
	const platform = process.platform;
	if (windowHidden || (platform !== 'win32' && platform !== 'darwin' && platform !== 'linux'))
		return undefined;
	const record = new FileDesktopTrayRecord(dataRoot.trayStateFile);
	const clientExecutable = resolveClientExecutable();
	const clientEnvironment = resolveClientEnvironment();
	const applicationName = distribution.applicationName;
	const intl = createOrchbeeIntl(resolveOrchbeeLocale(app.getPreferredSystemLanguages()));
	return new DesktopBackgroundRuntime({
		applicationName,
		askToLeave,
		closeWindow: () => application?.window?.close(),
		createSurface: (actions) =>
			new DesktopBackgroundTray({
				applicationName,
				distribution: distribution.dataScope.kind,
				iconDirectory: resolveTrayIconDirectory(),
				intl,
				onNoticeShown: containListenerFault(recordEvent, 'tray', actions.onNoticeShown, undefined),
				onOpenAgent: containListenerFault(recordEvent, 'tray', actions.onOpenAgent, undefined),
				onQuit: containListenerFault(recordEvent, 'tray', actions.onQuit, undefined),
				onQuitAll: containListenerFault(recordEvent, 'tray', actions.onQuitAll, undefined),
				onReopen: containListenerFault(recordEvent, 'tray', actions.onReopen, undefined),
				platform,
			}),
		intl,
		noticeShown: await record.readNoticeShown(),
		quit: () => app.quit(),
		readStopStatus: (stopId) =>
			readServerStopStatus(clientExecutable, sessionArguments(), clientEnvironment, stopId),
		record,
		recordEvent,
		release: platform === 'darwin' ? 'close-window' : 'quit',
		reopen: (target) => {
			// A menu-bar menu leaves the application that was active before it, so Open Orchbee makes
			// Orchbee the active one; the window it shows would otherwise open behind.
			if (platform === 'darwin') app.focus({ steal: true });
			void application
				?.openWindow()
				.then(() => {
					if (target !== undefined) application?.requestAgentNavigation(target);
				})
				.catch(() => undefined);
		},
		requestSessionStop: (stopId) => application?.requestSessionStop(stopId) ?? false,
		showWindow: async () => {
			await application?.openWindow().catch(() => undefined);
			return application?.window;
		},
		stay,
		stopListedSessions: () =>
			sessions?.stopEvery(intl.formatMessage(sessionSwitcherMessages.defaultLabel)),
	});
}

/**
 * Asks the page about unsaved edits before something that ends in a quit or a close starts; a window
 * started hidden asks nothing.
 */
function askToLeave(): Promise<boolean> {
	return quitVeto?.askToLeave() ?? Promise.resolve(true);
}

/** Desktop stays after a leave that `askToLeave` let go, so the next one asks again. */
function stay(): void {
	quitVeto?.stay();
}

async function resolveRendererUrl(): Promise<URL> {
	const developmentUrl = packaged ? undefined : process.env[RENDERER_URL_ENVIRONMENT_KEY];
	if (developmentUrl !== undefined) return new URL(developmentUrl);
	await installDesktopRendererScheme(
		protocol,
		packaged
			? path.join(process.resourcesPath, PACKAGED_RENDERER_DIRECTORY)
			: requiredEnvironment(RENDERER_ROOT_ENVIRONMENT_KEY),
		(fileUrl) => net.fetch(fileUrl),
	);
	return new URL(DESKTOP_RENDERER_URL);
}

/**
 * The menu, its window Actions, macOS Secure Keyboard Entry, and the diagnostic bundle with, on
 * Windows, its taskbar task; returns their removal.
 */
function installPlatformActions(application: DesktopServerClientApplication): () => void {
	const intl = createOrchbeeIntl(resolveOrchbeeLocale(app.getPreferredSystemLanguages()));
	const windowActions = new DesktopWindowActions(application);
	const diagnosticsActions = new DesktopDiagnosticsActions(
		new DesktopDiagnosticsRuntime({
			clientEnvironment: resolveClientEnvironment(),
			clientExecutable: resolveClientExecutable(),
			intl,
			recordEvent,
			window: () => application.window,
		}),
		process.platform,
	);
	saveDiagnosticBundle = () => diagnosticsActions.invokeSaveBundle('menu');
	// The title bar overlay hides the Windows menu bar, so the taskbar's Jump List holds the same
	// Action; a checkout's Electron has no identity of its own to hold one. The macOS menu bar always
	// shows, so its Help menu is enough.
	if (process.platform === 'win32' && packaged) {
		app.setUserTasks([
			{
				arguments: SAVE_DIAGNOSTIC_BUNDLE_SWITCH,
				description: intl.formatMessage(desktopDiagnosticsMessages.taskDescription),
				iconIndex: 0,
				iconPath: windowStartProgram,
				program: windowStartProgram,
				title: intl.formatMessage(desktopDiagnosticsMessages.saveBundle),
			},
		]);
	}
	const secureKeyboardEntry = new DesktopSecureKeyboardEntry(
		process.platform,
		{
			isEnabled: () => app.isSecureKeyboardEntryEnabled(),
			setEnabled: (enabled) => app.setSecureKeyboardEntryEnabled(enabled),
		},
		process.platform === 'darwin' && app.isActive(),
	);
	const secureKeyboardEntryActions = new DesktopSecureKeyboardEntryActions(secureKeyboardEntry);
	const activateSecureKeyboardEntry = (): void => secureKeyboardEntry.activate();
	const deactivateSecureKeyboardEntry = (): void => secureKeyboardEntry.deactivate();
	app.on('browser-window-focus', activateSecureKeyboardEntry);
	app.on('browser-window-blur', deactivateSecureKeyboardEntry);
	const menuBackground = background;
	const menuListener = <Args extends readonly unknown[], Result>(
		listener: (...args: Args) => Result,
		fallback: Result,
	): ((...args: Args) => Result) =>
		containListenerFault(recordEvent, 'application-menu', listener, fallback);
	const menu = installDesktopApplicationMenu(
		{
			background:
				menuBackground === undefined
					? undefined
					: {
							getQuitAllAvailability: () => ({
								kind: menuBackground.menuView.quitAll ? 'enabled' : 'disabled',
							}),
							getReopenAvailability: () => ({
								kind: menuBackground.menuView.windowShown ? 'hidden' : 'enabled',
							}),
							invokeQuitAll: menuListener(() => menuBackground.quitAllRequested(), undefined),
							invokeReopen: menuListener(
								() => void application.openWindow().catch(() => undefined),
								undefined,
							),
						},
			editPage: menuListener((command) => application.editPage(command), false),
			getSecureKeyboardEntryAvailability: () => secureKeyboardEntryActions.getToggleAvailability(),
			getToggleFullScreenAvailability: () => windowActions.getToggleFullScreenAvailability(),
			getToggleMaximizedAvailability: () => windowActions.getToggleMaximizedAvailability(),
			invokeToggleFullScreen: menuListener(
				(source) => windowActions.invokeToggleFullScreen(source),
				false,
			),
			invokeToggleMaximized: menuListener(
				(source) => windowActions.invokeToggleMaximized(source),
				false,
			),
			invokeToggleSecureKeyboardEntry: menuListener(
				(source) => secureKeyboardEntryActions.invokeToggle(source),
				false,
			),
			saveDiagnosticBundle: {
				getAvailability: () => diagnosticsActions.getSaveBundleAvailability(),
				invoke: menuListener((source) => diagnosticsActions.invokeSaveBundle(source), false),
			},
		},
		{ applicationName: distribution.applicationName, intl },
		process.platform,
	);
	return () => {
		app.off('browser-window-focus', activateSecureKeyboardEntry);
		app.off('browser-window-blur', deactivateSecureKeyboardEntry);
		menu.dispose();
		saveDiagnosticBundle = undefined;
		diagnosticsActions.dispose();
		secureKeyboardEntryActions.dispose();
		windowActions.dispose();
		secureKeyboardEntry.dispose();
	};
}

let application: DesktopServerClientApplication | undefined;
let background: DesktopBackgroundRuntime | undefined;
/** Holds a quit while the window's File Bar holds unsaved work; none for a window started hidden. */
let quitVeto: DesktopQuitVeto | undefined;
let removePlatformActions: (() => void) | undefined;
let windowUpdate: DesktopWindowUpdate | undefined;
/** The saved machines' process, started once Desktop runs. */
let machines: DesktopMachinesProcess | undefined;
/** This computer's Sessions' process, which the Session switcher reads; started once Desktop runs. */
let sessions: DesktopSessionsProcess | undefined;
/** The window's Session's page host, which runs while the window holds web pages. */
let pagesProcess: DesktopPagesProcess | undefined;
/**
 * The Session the window shows, by the name Main gives every process it runs for the window:
 * Desktop's own until the person switches with the Session switcher; undefined while Desktop names
 * none, when the Client's own environment chooses.
 */
let windowSession: string | undefined;
/** The Session the window last showed, which a later launch opens again. */
const sessionRecord = new FileDesktopSessionRecord(dataRoot.sessionStateFile);
/** The version whose window did not open when Orchbee last switched to it. */
const updateRecord = new FileDesktopUpdateRecord(dataRoot.updateStateFile);
let saveDiagnosticBundle: (() => boolean) | undefined;
let windowStoreTendTimer: ReturnType<typeof setTimeout> | undefined;
/** A Save Diagnostic Bundle task that started Orchbee waits for the Action to be installed. */
let diagnosticBundleRequested = process.argv.includes(SAVE_DIAGNOSTIC_BUNDLE_SWITCH);
let windowStateSettled = false;
/** Whether a quit has gone ahead, which a start that fails after it does not report. */
let quitRequested = false;
/** Whether `start` failed, so that the quit it began ends with exit code 1. */
let startFailed = false;

/**
 * Schedules one background `--tend-window-store` run for a packaged window that uses a window
 * store, so retired window versions and flat-layout leftovers leave disk once any replaced process
 * has exited, without waiting for a future update.
 */
function scheduleWindowStoreTend(): void {
	if (windowDesktopRoot === null) return;
	const timer = setTimeout(() => {
		windowStoreTendTimer = undefined;
		const child = spawn(resolveClientExecutable(), ['--tend-window-store'], {
			cwd: homeFolder,
			env: resolveClientEnvironment(),
			stdio: 'ignore',
			windowsHide: true,
		});
		child.on('error', () => undefined);
		child.unref();
	}, WINDOW_STORE_TEND_DELAY_MILLISECONDS);
	timer.unref();
	windowStoreTendTimer = timer;
}

/** Brings the window forward, so the save dialog opens over it, then starts the save. */
function requestDiagnosticBundle(): void {
	const save = saveDiagnosticBundle;
	if (save === undefined) {
		diagnosticBundleRequested = true;
		return;
	}
	void (application?.openWindow() ?? Promise.resolve()).then(save, save);
}

/**
 * Answers a second launch. The launch Setup makes when it finishes switches this window to the
 * version it installed, at the place the window shows; every other launch, or a switch that does
 * not start, only brings the window forward.
 */
async function answerSecondLaunch(): Promise<void> {
	const update = windowUpdate;
	const switched =
		update !== undefined &&
		(await isSetupLaunch(update)) &&
		(await update.switchIfOffered(() => update.askPlace()));
	if (!switched) await application?.openWindow().catch(() => undefined);
}

/** Whether this launch is the one Setup made: its marker names the version the store now offers. */
async function isSetupLaunch(update: DesktopWindowUpdate): Promise<boolean> {
	if (process.platform !== 'win32' || windowDesktopRoot === null) return false;
	await update.refresh();
	return takeSetupLaunch({
		desktopRoot: windowDesktopRoot,
		now: Date.now(),
		offeredVersion: update.offeredVersion,
	});
}

/**
 * Asks again for a quit that was held. Electron records whether a quit goes ahead only once its
 * `before-quit` handlers and the promises they settled have run, so a second quit asked for from
 * there closes the window and is then recorded as held: macOS would keep Orchbee running without a
 * window.
 */
function quitAgain(): void {
	setImmediate(() => app.quit());
}

/** What names the window's Session to a process Main starts for it now. */
function sessionArguments(): readonly string[] {
	return windowSession === undefined ? [] : ['--session', windowSession];
}

/** The environment of the machine helpers and the Sessions' process, which name the window's Session. */
function helperEnvironment(): NodeJS.ProcessEnv {
	return machineEnvironment(resolveClientEnvironment(), windowSession);
}

/**
 * Tells the icon about this computer's Sessions where the build offers the Session switcher: the
 * icon names the window's Session while two or more exist, and Quit All counts what every Session
 * runs.
 */
function followWindowSession(): void {
	const process = sessions;
	if (background === undefined || process === undefined) return;
	if (!process.offered) {
		background.switcherChanged(null);
		return;
	}
	const intl = createOrchbeeIntl(resolveOrchbeeLocale(app.getPreferredSystemLanguages()));
	background.switcherChanged({
		...process.activity(),
		label: process.windowLabel(intl.formatMessage(sessionSwitcherMessages.defaultLabel)),
	});
}

/**
 * Shows the Session `name` in the window, as the Session switcher asks: every process Main starts
 * for the window names it from now on, the saved machines' process starts again for its machines,
 * and the window loads again at `place`, which starts the Session when it is stopped. The Session
 * the window showed keeps running.
 */
function switchSession(name: string, place: DesktopRelaunchPlace | null): void {
	// Letter case does not tell Sessions apart.
	if (sessions?.current?.toLowerCase() === name.toLowerCase()) return;
	windowSession = name;
	if (!windowHidden) void sessionRecord.write(name);
	machines?.restart(helperEnvironment());
	pagesProcess?.switchSession(helperEnvironment());
	sessions?.currentChanged();
	application?.reloadWindow(place);
	recordEvent('info', 'session-switched');
}

/**
 * Whether the environment names the window's Session, which then wins over the one it last showed.
 * Outside a release Desktop names the Session itself, so only `ORCHBEE_DESKTOP_SESSION` can; a
 * release's Client reads its own environment.
 */
function sessionNamedByEnvironment(): boolean {
	if (automationEnvironment[SESSION_ENVIRONMENT_KEY] !== undefined) return true;
	if (resolveDesktopSessionName(distribution) !== undefined) return false;
	const environment = resolveClientEnvironment();
	return CLIENT_SESSION_ENVIRONMENT_KEYS.some((key) => (environment[key] ?? '') !== '');
}

/**
 * Opens the window on `remembered`, the Session it last showed, as a restart or an Update relaunch
 * finds it, once the Sessions' list names that Session: naming one the list does not would create
 * it, so a Session deleted since, or a list that does not come in time, leaves the distribution's.
 */
async function reopenRememberedSession(remembered: string | undefined): Promise<void> {
	const own = (windowSession ?? DEFAULT_SESSION).toLowerCase();
	if (remembered === undefined || remembered.toLowerCase() === own) return;
	const listed = await sessions?.listed(remembered, REMEMBERED_SESSION_WAIT_MILLISECONDS);
	if (listed === undefined) return;
	windowSession = listed;
	sessions?.currentChanged();
	recordEvent('info', 'session-reopened');
}

async function start(): Promise<void> {
	const rendererUrl = await resolveRendererUrl();
	if (!isPermittedDesktopRendererUrl(rendererUrl)) {
		throw new Error('The Desktop renderer URL is not permitted.');
	}
	windowSession =
		automationEnvironment[SESSION_ENVIRONMENT_KEY] ?? resolveDesktopSessionName(distribution);
	// A window started hidden for automation neither reopens nor records its Session, as it keeps no
	// placement.
	const remembered = windowHidden || sessionNamedByEnvironment() ? undefined : sessionRecord.read();
	background = await createBackground();
	if (!windowHidden) {
		const veto = new DesktopQuitVeto({
			ask: (quitId, pages) => application?.askToQuit(quitId, pages) ?? false,
			closeWindow: () => application?.window?.close(),
			keepPages: () => application?.keepPages(),
			leavePages: () => application?.leavePages() ?? Promise.resolve([]),
			quit: quitAgain,
			runsPages: () => application?.runsPages ?? false,
			showWindow: () => void application?.openWindow().catch(() => undefined),
			unsaved: () => application?.unsavedEdits ?? false,
		});
		quitVeto = veto;
		// Shutdown and logoff are never delayed, so nothing is asked from then on (Linux and macOS;
		// Windows tells the window).
		powerMonitor.on('shutdown', () => veto.giveWay());
	}
	// A first instance has no Setup launch to answer; it deletes a marker that Setup left unread.
	if (process.platform === 'win32' && windowDesktopRoot !== null) {
		await discardSetupLaunch(windowDesktopRoot);
	}
	// Electron holds the folder of a partition it opened until it ends, so before any page opens one.
	await removeDiscardedPartitions();
	if (fallbackFrom !== null) await updateRecord.writeFailed(fallbackFrom);
	windowUpdate = createWindowUpdate(await updateRecord.readFailed());
	windowUpdate.start();
	// The process answers whether this build offers the Session switcher, and names the Session the
	// window shows while Desktop names none.
	sessions = new DesktopSessionsProcess({
		changed: followWindowSession,
		clientEnvironment: helperEnvironment(),
		clientExecutable: resolveClientExecutable(),
		current: () => windowSession,
		recordEvent,
		switchTo: switchSession,
	});
	sessions.start();
	// Before anything starts for the window's Session, so all of it names the same one.
	await reopenRememberedSession(await remembered);
	// The process answers whether this host reaches saved machines, as the TUI's capability does.
	machines = new DesktopMachinesProcess({
		clientEnvironment: helperEnvironment(),
		clientExecutable: resolveClientExecutable(),
		recordEvent,
	});
	machines.start();
	pagesProcess = new DesktopPagesProcess({
		clientEnvironment: helperEnvironment(),
		clientExecutable: resolveClientExecutable(),
		recordEvent,
	});
	const started = new DesktopServerClientApplication({
		applicationVersion: ownVersion,
		background,
		checkoutName: resolveDesktopCheckoutName(distribution, process.platform),
		clientEnvironment: resolveClientEnvironment(),
		clientExecutable: resolveClientExecutable(),
		distribution: distribution.dataScope.kind,
		exitsOnFirstStartAnswer: (refusal) => {
			if (
				!givesWayToReplacedVersion({
					announced: relaunchAnnounced,
					elapsedMilliseconds: performance.now() - launchedAt,
					refusal,
				})
			) {
				return false;
			}
			// The launcher that announced this window starts the version it replaced.
			recordEvent('warning', 'window-relaunch-gave-way');
			background?.dispose();
			windowUpdate?.dispose();
			app.exit(1);
			return true;
		},
		homeFolder,
		machines,
		notificationClaims: new DesktopNotificationClaims(dataRoot.notifiedDirectory),
		pagesProcess,
		platform: process.platform,
		preloadPath: path.join(__dirname, '..', 'preload', 'preload.cjs'),
		quitVeto,
		windowIcon: resolveLinuxWindowIcon(),
		recordEvent,
		relaunchPlace: readRelaunchPlace(process.argv),
		rendererUrl,
		sessionArguments,
		sessions,
		windowHidden,
		windowStateOwner: new DesktopWindowStateOwner(
			new FileDesktopWindowStateStore(dataRoot.windowStateFile, {
				upgradeBackup: createUpgradeBackup(dataRoot.path, ownVersion),
			}),
			process.platform,
			reportWindowStateRecord,
		),
		windowUpdate,
	});
	application = started;
	app.on('activate', () => void started.openWindow().catch(() => undefined));
	await started.openWindow();
	if ((await updateRecord.readFailed()) === ownVersion) await updateRecord.writeFailed(null);
	// The menu reads each Action's availability when it is installed and when it opens; a hidden
	// title bar never opens it, so it waits for the window its accelerators act on.
	removePlatformActions = installPlatformActions(started);
	if (diagnosticBundleRequested) {
		diagnosticBundleRequested = false;
		requestDiagnosticBundle();
	}
	scheduleWindowStoreTend();
}

if (app.requestSingleInstanceLock()) {
	// A second launch only brings this window forward, or opens one where macOS kept none; the one
	// exception is the launch Setup makes when it finishes, which switches this window to the version
	// it installed. The taskbar's task starts a diagnostic bundle save.
	app.on('second-instance', (_event, argv) => {
		if (argv.includes(SAVE_DIAGNOSTIC_BUNDLE_SWITCH)) {
			requestDiagnosticBundle();
			return;
		}
		void answerSecondLaunch();
	});
	recordEvent('info', 'started');
	// Begun at once, since nothing of it waits for Electron.
	const leaving = leaveForWaitingVersion();
	void app
		.whenReady()
		.then(async () => {
			if (!(await leaving)) await start();
		})
		.catch((error: unknown) => {
			recordEvent('error', 'startup-failed');
			console.error('Orchbee Desktop startup failed.', error);
			// Automation reads the exit code, and a quit already under way is no failure to explain.
			if (!windowHidden && !quitRequested) showStartFailed();
			startFailed = true;
			windowStateSettled = true;
			app.quit();
		});
} else {
	windowStateSettled = true;
	app.quit();
}

app.on('before-quit', (event) => {
	// A quit that would drop the File Bar's unsaved work or leave web pages first waits for the pages'
	// leave checks and the person's answer.
	if (quitVeto?.holdQuit() === true) {
		event.preventDefault();
		background?.quitHeld();
		return;
	}
	// From here a close is never turned into a hide, whatever started the quit.
	background?.quitRequested();
	quitRequested = true;
	if (windowStateSettled || application === undefined) return;
	event.preventDefault();
	void application.settleWindowState().finally(() => {
		windowStateSettled = true;
		quitAgain();
	});
});

app.on('window-all-closed', () => {
	// The small window of an opening that updates goes before the first window of this version comes.
	if (process.platform !== 'darwin' && application !== undefined) app.quit();
});

// The development runtime restarts Main after a rebuild through an ordinary quit, which records the
// window's place first and closes the window even while terminals run or edits are unsaved; the
// Session keeps running, as it does after any quit.
if (!packaged && process.send !== undefined) {
	process.on('message', (message: unknown) => {
		if (!DesktopDevelopmentRestartRequestSchema.safeParse(message).success) return;
		quitVeto?.giveWay();
		app.quit();
	});
}

app.once('will-quit', () => {
	if (windowStoreTendTimer !== undefined) {
		clearTimeout(windowStoreTendTimer);
		windowStoreTendTimer = undefined;
	}
	removePlatformActions?.();
	removePlatformActions = undefined;
	background?.dispose();
	windowUpdate?.dispose();
	// The process leaves the hub once its standard input closes, whether or not Main is still there.
	void machines?.stop();
	// The Server learns that the window quits, unless Main exits before the line leaves.
	void pagesProcess?.stop();
	sessions?.stop();
	recordEvent('info', 'exited');
	// The quit would end with exit code 0, since Electron's quit ignores `process.exitCode`.
	if (startFailed) app.exit(1);
});

// Last, once every handler above is registered: from here a fault in one window, connection, message,
// or request is recorded and Main goes on.
process.off('uncaughtException', failStart);
containMainProcessFaults(recordEvent);
