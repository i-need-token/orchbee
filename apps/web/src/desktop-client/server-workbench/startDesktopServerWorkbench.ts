/**
 * The Workbench as a Server Client: one Client connection, through Main's relay, carries everything
 * this document reads and writes. It replaces the Main-owned renderer once that path is removed.
 */
import {
	DESKTOP_SERVER_CONNECTION_PORT_ROLES,
	DESKTOP_SERVER_CONNECTION_WINDOW_REQUEST,
	DesktopServerConnectionWindowMessageSchema,
	type DesktopServerConnectionBootstrap,
	type DesktopServerConnectionPortRole,
	type DesktopSessionRefusal,
} from '@orchbee/desktop-client-protocol';
import {
	createOrchbeeIntl,
	getOrchbeeTextDirection,
	OrchbeeI18nProvider,
	resolveOrchbeeLocale,
	sessionSwitcherMessages,
	workbenchMessages,
} from '@orchbee/i18n';
import { normalizePermittedExternalTerminalUrl } from '@orchbee/terminal';
import { TooltipProvider } from '@orchbee/ui/components';
import {
	WorkbenchWorkspaceIdSchema,
	type WorkbenchSnapshot,
} from '@orchbee/workbench-client-protocol';
import {
	loadWorkbenchFileBarHost,
	matchesWorkbenchProjectCreation,
	notificationSessionLabel,
	resolveActiveTerminalPresentationId,
	WorkbenchUpdateCheckModel,
	type WorkbenchClientUpdate,
	type WorkbenchSessions,
	type WorkbenchShortcutPlatform,
	type WorkbenchUpdateCheckUnavailableReason,
} from '../../workbench';
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { ApplicationLocaleController } from '../../application-locale';
import { createWebApplicationRouting } from '../../application-routing';
import {
	KeyboardShortcutSettingsController,
	loadKeyboardShortcutScopedRules,
} from '../../keyboard-shortcuts';
import { MacosTerminalInputSettingsController } from '../../macos-terminal-input-settings';
import { runApplicationCleanup } from '../../runApplicationCleanup';
import {
	createBrowserTerminalNotificationCapability,
	TerminalFeedbackSettingsController,
} from '../../terminal-feedback-settings';
import { TerminalInteractionSettingsController } from '../../terminal-interaction-settings';
import { TerminalSettingsController } from '../../terminal-settings';
import {
	admitsAutomaticWorkspace,
	askServerUpdateCheck,
	countServerMachineTerminals,
	createServerTerminalColorsSource,
	createServerWorkbenchRuntime,
	loadServerFileSessions,
	ProjectedTerminalSurface,
	ServerConnection,
	ServerTerminalDefaultSettingsClient,
	ServerTerminalLaunchProfileClient,
	ServerUserSettingsClient,
	ServerWorkbenchSession,
	releaseServerMachine,
	serverSessionServes,
	stopServerSession,
	workspaceLaunchAction,
	type ProjectedTerminalPlatformEffects,
	type ServerWorkbenchRuntime,
} from '../../workbench-client';
import { bindDesktopBackgroundStatus, DesktopBackgroundStatusClient } from '../background-status';
import {
	DesktopMachinesClient,
	machinesAskingToLeave,
	machinesReleasingSession,
} from '../machines';
import { DesktopWindowUpdateClient } from '../window-update';
import { DesktopWorkbench } from '../desktop-workbench';
import { receiveDesktopFileDrops } from '../file-drop';
import { DesktopFileHostClient } from '../file-host';
import { DesktopNotificationClaimClient } from '../notification-claims';
import { DesktopProjectFolderAcquisitionClient } from '../project-folder-acquisition';
import { SessionUnavailable, type DesktopSystem } from '../session-unavailable';
import { DesktopSessionsClient, sessionsAskingToLeave } from '../sessions';
import { WorkbenchFailure } from '../workbench-failure';
import { followDesktopWindowCaption } from '../window-caption';
import { forwardDesktopWindowFaults } from '../window-fault';
import { DesktopBackgroundSessions } from './DesktopBackgroundSessions';
import { DesktopRemoteSessions } from './DesktopRemoteSessions';
import { DesktopWorkbenchSurfaces } from './DesktopWorkbenchSurfaces';
import { MessagePortServerCarrier } from './MessagePortServerCarrier';
import { LOCAL_MACHINE } from './local-machine';
import { requestMachineSession } from './requestMachineSession';

type DocumentElement = Pick<HTMLElement, 'dataset' | 'dir' | 'lang'>;

interface DesktopServerWorkbenchStorage {
	readonly focusRecovery?: Pick<Storage, 'getItem' | 'removeItem' | 'setItem'> | undefined;
	readonly preferences: Pick<Storage, 'getItem' | 'setItem'>;
}

interface DesktopServerConnectionAnnouncement {
	readonly backgroundStatusPort: MessagePort;
	readonly bootstrap: DesktopServerConnectionBootstrap;
	readonly connectionPort: MessagePort;
	readonly fileHostPort: MessagePort;
	readonly machinesPort: MessagePort;
	readonly notificationClaimsPort: MessagePort;
	readonly projectFolderPort: MessagePort;
	readonly sessionsPort: MessagePort;
	readonly windowUpdatePort: MessagePort;
}

function receiveConnection(targetWindow: Window): Promise<DesktopServerConnectionAnnouncement> {
	return new Promise((resolve, reject) => {
		const handleMessage = (event: MessageEvent<unknown>): void => {
			if (event.source !== targetWindow || event.ports.length === 0) return;
			targetWindow.removeEventListener('message', handleMessage);
			const portFor = (role: DesktopServerConnectionPortRole): MessagePort | undefined =>
				event.ports[DESKTOP_SERVER_CONNECTION_PORT_ROLES.indexOf(role)];
			const connectionPort = portFor('server-connection');
			const projectFolderPort = portFor('project-folder-acquisition');
			const backgroundStatusPort = portFor('background-status');
			const windowUpdatePort = portFor('window-update');
			const machinesPort = portFor('machines');
			const sessionsPort = portFor('sessions');
			const fileHostPort = portFor('file-host');
			const notificationClaimsPort = portFor('notification-claims');
			const message = DesktopServerConnectionWindowMessageSchema.safeParse(event.data);
			if (
				message.success &&
				event.ports.length === DESKTOP_SERVER_CONNECTION_PORT_ROLES.length &&
				connectionPort !== undefined &&
				projectFolderPort !== undefined &&
				backgroundStatusPort !== undefined &&
				windowUpdatePort !== undefined &&
				machinesPort !== undefined &&
				sessionsPort !== undefined &&
				fileHostPort !== undefined &&
				notificationClaimsPort !== undefined
			) {
				resolve({
					backgroundStatusPort,
					bootstrap: message.data.bootstrap,
					connectionPort,
					fileHostPort,
					machinesPort,
					notificationClaimsPort,
					projectFolderPort,
					sessionsPort,
					windowUpdatePort,
				});
				return;
			}
			for (const port of event.ports) port.close();
			reject(new Error('The Server connection announcement is invalid.'));
		};
		targetWindow.addEventListener('message', handleMessage);
		targetWindow.postMessage(
			{ type: DESKTOP_SERVER_CONNECTION_WINDOW_REQUEST },
			targetWindow.location.origin,
		);
	});
}

/**
 * Why Check for updates can never run in this window, in the order About decides it: a development
 * build, a window Main can offer no newer version, then a Session whose handshake lacks the request.
 */
function updateCheckUnavailable(
	bootstrap: DesktopServerConnectionBootstrap,
): WorkbenchUpdateCheckUnavailableReason | null {
	if (bootstrap.distribution === 'development') return 'development';
	if (!bootstrap.windowUpdatesOffered) return 'installation';
	if (!serverSessionServes(bootstrap.negotiatedCapabilities, 'check-for-updates')) return 'session';
	return null;
}

/**
 * Where New Workspace starts on another machine while no Workspace there is focused: the folder of
 * its first Workspace, since no contract names that computer's home yet.
 */
function remoteDefaultDirectory(snapshot: WorkbenchSnapshot): string {
	const { directories, workspaces } = snapshot.navigation;
	const [first] = workspaces;
	return (
		first?.terminalDirectory ??
		directories.find((directory) => directory.directoryId === first?.primaryDirectoryId)?.path ??
		'/'
	);
}

/** Main hands a window's address to the person's browser, as the TUI opens a link itself. */
function openExternalBrowserUrl(targetWindow: Window, target: string): boolean {
	const url = normalizePermittedExternalTerminalUrl(target);
	if (url === null) return false;
	targetWindow.open(url, '_blank', 'noopener,noreferrer');
	return true;
}

function browserPlatformEffects(targetWindow: Window): ProjectedTerminalPlatformEffects {
	return {
		openExternal: (target) =>
			openExternalBrowserUrl(targetWindow, target)
				? { kind: 'completed' }
				: { code: 'link-policy-blocked', kind: 'failed', retryable: false },
		readClipboardText: async () => {
			try {
				return { kind: 'completed', text: await targetWindow.navigator.clipboard.readText() };
			} catch {
				return { code: 'browser-clipboard-read-failed', kind: 'failed', retryable: false };
			}
		},
		// A selection export finishes after its user activation has expired, so this cannot require one.
		writeClipboardText: async (text) => {
			try {
				await targetWindow.navigator.clipboard.writeText(text);
				return { kind: 'completed' };
			} catch {
				return { code: 'browser-clipboard-write-failed', kind: 'failed', retryable: false };
			}
		},
	};
}

/**
 * The Session holds the person's language and theme, so a window that cannot reach it follows the
 * system's. Trying again reloads the document, which has Main start the Session again; the Session
 * switcher, where the build offers it, shows another Session instead.
 */
function showSessionUnavailable(
	targetWindow: Window,
	reactRoot: Root,
	documentElement: DocumentElement,
	preferredLocales: readonly string[],
	system: DesktopSystem,
	refusal: DesktopSessionRefusal | null,
	sessions?: WorkbenchSessions,
): void {
	const locale = resolveOrchbeeLocale(preferredLocales);
	documentElement.lang = locale;
	documentElement.dir = getOrchbeeTextDirection(locale);
	documentElement.dataset['theme'] = targetWindow.matchMedia('(prefers-color-scheme: dark)').matches
		? 'dark'
		: 'light';
	reactRoot.render(
		createElement(
			OrchbeeI18nProvider,
			{ locale },
			createElement(
				TooltipProvider,
				null,
				createElement(SessionUnavailable, {
					onTryAgain: () => targetWindow.location.reload(),
					refusal,
					sessions,
					system,
				}),
			),
		),
	);
}

async function run(
	targetWindow: Window,
	reactRoot: Root,
	documentElement: DocumentElement,
	preferredLocales: readonly string[],
	shortcutPlatform: WorkbenchShortcutPlatform,
	system: DesktopSystem,
	ctrlCCopiesSelection: boolean,
	storage: DesktopServerWorkbenchStorage,
): Promise<void> {
	const {
		backgroundStatusPort,
		bootstrap,
		connectionPort,
		fileHostPort,
		machinesPort,
		notificationClaimsPort,
		projectFolderPort,
		sessionsPort,
		windowUpdatePort,
	} = await receiveConnection(targetWindow);
	const notificationClaims = new DesktopNotificationClaimClient(notificationClaimsPort);
	targetWindow.addEventListener('unload', () => notificationClaims.dispose(), { once: true });
	const backgroundStatus = new DesktopBackgroundStatusClient(backgroundStatusPort);
	targetWindow.addEventListener('unload', () => backgroundStatus.dispose(), { once: true });
	const takeFileDrop = receiveDesktopFileDrops(targetWindow);
	const fileHost = new DesktopFileHostClient(
		fileHostPort,
		system,
		async () => (await takeFileDrop())?.paths ?? null,
	);
	targetWindow.addEventListener('unload', () => fileHost.dispose(), { once: true });
	// Before the unmount below, which the same end of the document runs on its unload.
	targetWindow.addEventListener('pagehide', () => fileHost.leaveEdits(), { once: true });
	const reload = (): void => {
		void fileHost.askToReload().then((proceed) => {
			if (proceed) targetWindow.location.reload();
		});
	};
	// Main closes its end where the build offers no Session switcher; then no list ever arrives and
	// no switcher shows.
	const sessionsClient = new DesktopSessionsClient(sessionsPort);
	targetWindow.addEventListener('unload', () => sessionsClient.dispose(), { once: true });
	const sessions = sessionsAskingToLeave(sessionsClient, () => fileHost.askToLeave('window'));
	let runtime: ServerWorkbenchRuntime | undefined;
	// The relaunched window opens at the terminal this one displays, else at its Workspace.
	const windowUpdate = new DesktopWindowUpdateClient(
		windowUpdatePort,
		() => {
			if (runtime === undefined) return null;
			const presentationId = resolveActiveTerminalPresentationId(runtime.projectWorkspaceRuntime);
			if (presentationId !== null) return { kind: 'terminal', presentationId };
			const location = runtime.projectWorkspaceRuntime.getSnapshot().activeLocation;
			const workspace = WorkbenchWorkspaceIdSchema.safeParse(
				location.kind === 'workspace' ? location.workspaceId : undefined,
			);
			return workspace.success ? { kind: 'workspace', workspaceId: workspace.data } : null;
		},
		() => targetWindow.location.reload(),
	);
	targetWindow.addEventListener('unload', () => windowUpdate.dispose(), { once: true });
	const connection = new ServerConnection(new MessagePortServerCarrier(connectionPort));
	targetWindow.addEventListener('unload', () => connection.close(), { once: true });
	const session = await ServerWorkbenchSession.open(connection).catch(() => null);
	if (session === null) {
		// A refused start leaves Main's connection nothing to reach, so it ends before any read.
		showSessionUnavailable(
			targetWindow,
			reactRoot,
			documentElement,
			preferredLocales,
			system,
			bootstrap.sessionRefusal,
			sessions,
		);
		return;
	}
	// The list is read every few seconds; a connection that ends reads it at once, so a window whose
	// Session stopped says so without waiting.
	session.onEnded(() => sessions.refresh());
	// The Sessions of other machines the window holds but does not show, once the machines are read.
	let background: DesktopBackgroundSessions | undefined;
	// Quit All in the menu of Main's notification-area or menu-bar icon stops the Session through
	// this connection, once the hub has taken the stop of every connected machine's Session.
	backgroundStatus.serveSessionStop(async (stopId) => {
		await background?.stopMachines();
		return stopServerSession(session, stopId);
	});

	// Check for updates asks this Session's Server to run its update job now, and follows the run's
	// download and install where the Session lists them; what it installs reaches the window as
	// Main's offer, refreshed directly from disk once the check settles so a coalesced filesystem
	// watch event never delays it, and About and the footer read one state.
	const updatePhases = serverSessionServes(
		bootstrap.negotiatedCapabilities,
		'follow-update-phases',
	);
	const updateCheck = new WorkbenchUpdateCheckModel({
		ask: async (action) => {
			const answer = await askServerUpdateCheck(session, action, updatePhases);
			if (answer.kind === 'installed' || answer.kind === 'up-to-date') windowUpdate.refresh();
			return answer;
		},
		offer: windowUpdate,
		unavailable: updateCheckUnavailable(bootstrap),
	});
	const clientUpdate: WorkbenchClientUpdate = {
		answerHostReplacement: windowUpdate.answerHostReplacement,
		check: updateCheck,
		getSnapshot: windowUpdate.getSnapshot,
		request: windowUpdate.request,
		subscribe: windowUpdate.subscribe,
		subscribeFailed: windowUpdate.subscribeFailed,
		subscribeHostReplacement: windowUpdate.subscribeHostReplacement,
		subscribeWaiting: windowUpdate.subscribeWaiting,
	};

	// Search is withheld in every distribution until it is finished (ORC-424); its code stays
	// for later.
	const searchOffered = false;
	// The File Bar's code loads before anything that lists its shortcuts, opens its sessions or shows
	// it, so nothing ever shows part of it.
	const [openFileSessions, fileBarHost, scopedShortcutRules] = await Promise.all([
		loadServerFileSessions(),
		loadWorkbenchFileBarHost(),
		loadKeyboardShortcutScopedRules(),
	]);
	const environmentMarker =
		bootstrap.distribution === 'release'
			? undefined
			: { checkoutName: bootstrap.checkoutName, environment: bootstrap.distribution };
	const userSettings = new ServerUserSettingsClient(connection, session.snapshot.sessionId);
	const terminalDefaultSettingsClient = new ServerTerminalDefaultSettingsClient(userSettings);
	const terminalLaunchProfileClient = new ServerTerminalLaunchProfileClient(userSettings, {
		installedShells: bootstrap.installedShells,
		loginShell: bootstrap.loginShellAvailable,
	});
	const applicationLocaleController = new ApplicationLocaleController({
		documentElement,
		preferredLocales,
		userSettings,
	});
	// Main closes its end where the window offers no saved machines; then no view ever arrives and
	// Settings shows no Machines category.
	const machines = new DesktopMachinesClient(
		machinesPort,
		applicationLocaleController.getSnapshot().effectiveLocale,
	);
	const stopMachinesLocale = applicationLocaleController.subscribe(() =>
		machines.setLocale(applicationLocaleController.getSnapshot().effectiveLocale),
	);
	// Shortcut overrides are this device's own, so browser storage keeps them.
	const keyboardShortcutSettingsController = new KeyboardShortcutSettingsController({
		platform: shortcutPlatform,
		scopedShortcuts: { entries: fileBarHost.scopedShortcuts, rules: scopedShortcutRules },
		searchOffered,
		storage: storage.preferences,
	});
	const macosTerminalInputSettingsController =
		shortcutPlatform === 'apple'
			? new MacosTerminalInputSettingsController(userSettings)
			: undefined;
	const systemTheme = targetWindow.matchMedia('(prefers-color-scheme: dark)');
	const terminalSettingsController = new TerminalSettingsController({
		systemTheme,
		themeTarget: documentElement,
		userSettings,
	});
	const terminalInteractionSettingsController = new TerminalInteractionSettingsController(
		userSettings,
	);
	const terminalFeedbackSettingsController = new TerminalFeedbackSettingsController({
		claimAgentNotification: notificationClaims.claim,
		// A page cannot show a window Main hid, so a notification click asks Main to show it first.
		notificationCapability: createBrowserTerminalNotificationCapability({
			focus: () => {
				backgroundStatus.requestWindow();
				targetWindow.focus();
			},
		}),
		userSettings,
	});

	let surfaces: DesktopWorkbenchSurfaces | undefined;
	let stopBackgroundStatus: (() => void) | undefined;
	const projectFolderAcquisition = new DesktopProjectFolderAcquisitionClient(
		projectFolderPort,
		undefined,
		// The Server settles a creation only once its publication carries it, so a Project this
		// window shows is already every Client's.
		(receipt) =>
			Promise.resolve(
				runtime !== undefined &&
					matchesWorkbenchProjectCreation(runtime.projectWorkspaceRuntime, receipt),
			),
	);
	targetWindow.addEventListener(
		'unload',
		() => {
			runApplicationCleanup(
				[
					() => reactRoot.unmount(),
					() => stopBackgroundStatus?.(),
					() => background?.dispose(),
					() => surfaces?.dispose(),
					() => runtime?.dispose(),
					() => projectFolderAcquisition.dispose(),
					() => updateCheck.dispose(),
					() => keyboardShortcutSettingsController.dispose(),
					() => terminalSettingsController.dispose(),
					() => terminalInteractionSettingsController.dispose(),
					() => terminalFeedbackSettingsController.dispose(),
					() => macosTerminalInputSettingsController?.dispose(),
					() => stopMachinesLocale(),
					() => machines.dispose(),
					() => applicationLocaleController.dispose(),
					() => terminalLaunchProfileClient.dispose(),
					() => terminalDefaultSettingsClient.dispose(),
					() => userSettings.dispose(),
					() => session.dispose(),
				],
				'Desktop Server Workbench cleanup failed.',
			);
		},
		{ once: true },
	);

	await userSettings.refresh();
	runtime = createServerWorkbenchRuntime({
		agentCompletionAcknowledgement: serverSessionServes(
			bootstrap.negotiatedCapabilities,
			'acknowledge-agent-completion',
		),
		childTerminalActions: serverSessionServes(
			bootstrap.negotiatedCapabilities,
			'manage-child-terminals',
		),
		agentConfirmations: serverSessionServes(
			bootstrap.negotiatedCapabilities,
			'follow-agent-confirmations',
		),
		machinePlacement: serverSessionServes(bootstrap.negotiatedCapabilities, 'change-machine'),
		applicationLocaleSource: applicationLocaleController,
		connection,
		defaultDirectory: bootstrap.defaultDirectory,
		documentElement,
		fileSessions: serverSessionServes(bootstrap.negotiatedCapabilities, 'open-file-sessions')
			? {
					capabilities: bootstrap.negotiatedCapabilities ?? [],
					machine: LOCAL_MACHINE,
					open: openFileSessions,
					remote: false,
					session: bootstrap.sessionName,
				}
			: undefined,
		focusRecoveryStorage: storage.focusRecovery,
		// Main names the person's home folder, and the Server it started runs beside it.
		homeDirectory: bootstrap.defaultDirectory,
		launchProfiles: terminalLaunchProfileClient,
		// A publication this document cannot apply leaves nothing current to show, so it disconnects.
		onPublicationFailure: () => session.dispose(),
		preferredLocales,
		quitAll: bootstrap.quitAllAvailable ? () => backgroundStatus.requestQuitAll() : undefined,
		relaunchPlace: bootstrap.relaunchPlace,
		session,
		ctrlCCopiesSelection,
		shortcutBindingSource: keyboardShortcutSettingsController,
		shortcutPlatform,
		terminalCompletionReminderObserver: terminalFeedbackSettingsController,
		terminalColorsSource: createServerTerminalColorsSource(terminalSettingsController, systemTheme),
		terminalHostName: bootstrap.terminalHostName,
		terminalInputConfigurationSource: macosTerminalInputSettingsController,
		terminalInteractionConfigurationSource: terminalInteractionSettingsController,
		terminalPlatformEffects: {
			...browserPlatformEffects(targetWindow),
			takeDroppedFileText: async () => (await takeFileDrop())?.text ?? null,
		},
		terminalPresentationConfigurationSource: terminalSettingsController,
		terminalRuntime: serverSessionServes(
			bootstrap.negotiatedCapabilities,
			'follow-terminal-runtime',
		),
		machineLabel: (machine) =>
			machines.getSnapshot()?.machines.find((saved) => saved.machine === machine)?.label ?? null,
		// Electron names the window after its page, which the taskbar and window switcher show.
		titleWindow: targetWindow,
	});
	// Where the Session runs remote nodes, removing a machine stops the Session's terminals there:
	// the page counts them, and the Session releases the machine before its record goes.
	const terminalRuntimeSource = runtime.terminalSurfaceCapability.terminalRuntimeSource;
	const sessionMachines = serverSessionServes(bootstrap.negotiatedCapabilities, 'release-machines')
		? machinesReleasingSession(machines, {
				release: (machine) => releaseServerMachine(session, machine),
				subscribe: (listener) => {
					const stopSnapshot = session.subscribe(listener);
					const stopRuntime = terminalRuntimeSource?.subscribe(listener);
					return () => {
						stopSnapshot();
						stopRuntime?.();
					};
				},
				terminals: (machine) =>
					countServerMachineTerminals(session.snapshot, machine, terminalRuntimeSource),
			})
		: machines;
	const sharedRouting = {
		applicationLocaleController,
		clientBuild: { distribution: bootstrap.distribution, version: bootstrap.applicationVersion },
		clientUpdate,
		environmentMarker,
		fileBarHost,
		keyboardShortcutSettingsController,
		layoutStorage: storage.preferences,
		macosTerminalInputSettingsController,
		machines: machinesAskingToLeave(sessionMachines, {
			askToLeave: () => fileHost.askToLeave('machine'),
			shown: () => surfaces?.shown() ?? null,
		}),
		openExternal: (target: string) => {
			openExternalBrowserUrl(targetWindow, target);
		},
		searchOffered,
		sessions,
		shortcutPlatform,
		terminalDefaultSettingsControl: terminalDefaultSettingsClient,
		terminalFeedbackSettingsController,
		terminalInteractionSettingsController,
		terminalLaunchProfileClient,
		terminalSettingsController,
		terminalSurface: ProjectedTerminalSurface,
	};
	const localRuntime = runtime;
	// Whether the window's own Session connection has ended, with the identity every render keeps.
	const sessionEnded = {
		getSnapshot: () => session.ended !== null,
		subscribe: (listener: () => void) => session.onEnded(listener),
	};
	const remoteSessions = new DesktopRemoteSessions((machine) =>
		requestMachineSession(targetWindow, machine),
	);
	const backgroundSessions = new DesktopBackgroundSessions({
		locale: applicationLocaleController,
		local: {
			agents: localRuntime.agentObservationSource,
			names: localRuntime.agentNameSource,
			runtime: localRuntime.projectWorkspaceRuntime,
			session,
		},
		machines,
		observer: terminalFeedbackSettingsController,
		open: (machine, workspaceId) => surfaces?.open(machine, workspaceId),
		remoteSessions,
		session: () =>
			notificationSessionLabel(
				sessions.getSnapshot(),
				createOrchbeeIntl(applicationLocaleController.current()).formatMessage(
					sessionSwitcherMessages.defaultLabel,
				),
			),
		shown: () => surfaces?.shown() ?? null,
	});
	background = backgroundSessions;
	// What Main's notification-area or menu-bar icon shows: every connected machine's Session.
	stopBackgroundStatus = bindDesktopBackgroundStatus({
		client: backgroundStatus,
		session,
		source: backgroundSessions,
	});
	const windowControls = shortcutPlatform === 'apple' ? 'leading' : 'trailing';
	const workbenchSurfaces = new DesktopWorkbenchSurfaces({
		// Another machine's surface carries only its Workspaces, Tabs and Panels: this computer's
		// folder picker, launch profiles, Quit All and window title stay with this computer's.
		createRemoteRuntime: (machine, remote) =>
			createServerWorkbenchRuntime({
				agentCompletionAcknowledgement: serverSessionServes(
					remote.capabilities,
					'acknowledge-agent-completion',
				),
				childTerminalActions: serverSessionServes(remote.capabilities, 'manage-child-terminals'),
				agentConfirmations: serverSessionServes(remote.capabilities, 'follow-agent-confirmations'),
				agentObservations: remote.agents,
				applicationLocaleSource: applicationLocaleController,
				connection: remote.connection,
				ctrlCCopiesSelection,
				defaultDirectory: remoteDefaultDirectory(remote.session.snapshot),
				documentElement,
				fileSessions: serverSessionServes(remote.capabilities, 'open-file-sessions')
					? {
							capabilities: remote.capabilities,
							machine,
							open: openFileSessions,
							remote: true,
							session: bootstrap.sessionName,
						}
					: undefined,
				// A publication this document cannot apply ends that connection, and the window returns home.
				onPublicationFailure: () => remote.session.dispose(),
				preferredLocales,
				session: remote.session,
				shortcutBindingSource: keyboardShortcutSettingsController,
				shortcutPlatform,
				terminalCompletionReminderObserver: terminalFeedbackSettingsController,
				terminalColorsSource: createServerTerminalColorsSource(
					terminalSettingsController,
					systemTheme,
				),
				// The far computer's name is unknown, so the directories its terminals report are left to
				// its Server's answer.
				terminalHostName: '',
				terminalInputConfigurationSource: macosTerminalInputSettingsController,
				terminalInteractionConfigurationSource: terminalInteractionSettingsController,
				terminalPlatformEffects: browserPlatformEffects(targetWindow),
				terminalPresentationConfigurationSource: terminalSettingsController,
				terminalRuntime: serverSessionServes(remote.capabilities, 'follow-terminal-runtime'),
			}),
		createRouting: (shown, machine, otherMachines, history, subscribeAgentNavigation) =>
			createWebApplicationRouting(
				{
					...sharedRouting,
					actionRuntime: shown.actionRuntime,
					agentNameSource: shown.agentNameSource,
					agentObservationSource: shown.agentObservationSource,
					authority: shown.authority,
					desktopFileHost: fileHost.portFor(machine),
					fileSessionPort: shown.fileSessionPort,
					otherMachines,
					projectFolderAcquisition: machine === null ? projectFolderAcquisition : undefined,
					projectWorkspaceRuntime: shown.projectWorkspaceRuntime,
					subscribeAgentNavigation,
					workspaceLocationSource: shown.workspaceLocationSource,
				},
				// A window has no address bar, and a reload needs the URL Main loaded it with. Focus
				// recovery returns it to where it was.
				history,
			),
		edits: fileHost,
		local: { runtime: localRuntime, session },
		machines,
		remoteSessions,
		render: (surface) => {
			// Dialogs and quick inputs, which show outside the Workbench, keep clear of the window's controls.
			documentElement.dataset['windowControls'] = windowControls;
			reactRoot.render(
				createElement(DesktopWorkbench, {
					applicationLocaleSource: applicationLocaleController,
					ended: sessionEnded,
					// A Workbench that failed to render recovers as a lost connection does, by a reload.
					failure: createElement(WorkbenchFailure, { onReload: reload }),
					heldBack: fileHost.heldBack,
					// Main reloads the window once a Server serves the Session again; the person's Reconnect
					// and a stopped Session's Start are reloads too, which start the Session, then connect.
					onReconnect: reload,
					router: surface.routing.router,
					sessions,
					terminalSurfaceCapability: surface.runtime.terminalSurfaceCapability,
					windowControls,
				}),
			);
		},
	});
	surfaces = workbenchSurfaces;
	workbenchSurfaces.start();
	backgroundStatus.serveAgentNavigation((target) => {
		workbenchSurfaces.openAgent(target.machine ?? LOCAL_MACHINE, () =>
			backgroundSessions.resolveAgentNavigation(target),
		);
	});

	if (bootstrap.automaticWorkspaceAllowed) {
		// A refusal leaves the Session as it is and the empty state offers the same creation; a lost
		// answer must not be repeated, because the Workspace may exist.
		void session.submit((snapshot) =>
			admitsAutomaticWorkspace(snapshot)
				? workspaceLaunchAction({
						directory: bootstrap.defaultDirectory,
						fallbackLabel: createOrchbeeIntl(applicationLocaleController.current()).formatMessage(
							workbenchMessages.workspaceDefaultName,
						),
						placement: { kind: 'ungrouped' },
						snapshot,
					})
				: null,
		);
	}
}

export function startDesktopServerWorkbench(
	targetWindow: Window,
	rootElement: Element | null,
	documentElement: DocumentElement,
	preferredLocales: readonly string[],
	shortcutPlatform: WorkbenchShortcutPlatform,
	system: DesktopSystem,
	ctrlCCopiesSelection: boolean,
	storage: DesktopServerWorkbenchStorage,
): void {
	if (!(rootElement instanceof HTMLElement)) {
		throw new Error('The Orchbee Desktop application root element is missing.');
	}
	// Before anything renders, so every fault this document meets reaches Main's log.
	forwardDesktopWindowFaults(targetWindow);
	const reactRoot = createRoot(rootElement);
	// Whatever this document shows, the Windows caption buttons draw in its theme.
	followDesktopWindowCaption(targetWindow);
	void run(
		targetWindow,
		reactRoot,
		documentElement,
		preferredLocales,
		shortcutPlatform,
		system,
		ctrlCCopiesSelection,
		storage,
	).catch(() => {
		showSessionUnavailable(
			targetWindow,
			reactRoot,
			documentElement,
			preferredLocales,
			system,
			null,
		);
	});
}
