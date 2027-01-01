import type { ActionRuntime } from '@orchbee/actions';
import {
	Workbench,
	WorkbenchTerminalsLeftChannel,
	findActiveTerminalFocusTarget,
	WorkbenchNotificationCards,
	focusActiveWebPage,
	invokeWorkbenchClientUpdate,
	invokeWorkbenchRepositoryStar,
	type WorkbenchAgentNameSource,
	type WorkbenchAgentNavigationSubscription,
	type WorkbenchAgentSource,
	type WorkbenchAuthority,
	type WorkbenchClientBuild,
	type WorkbenchClientUpdate,
	type WorkbenchEnvironmentMarker,
	type WorkbenchFileBarHost,
	type WorkbenchNavigationPort,
	type WorkbenchOtherMachines,
	type WorkbenchProjectWorkspaceRuntime,
	type WorkbenchProjectFolderAcquisition,
	type WorkbenchSessions,
	type WorkbenchShortcutPlatform,
	type WorkbenchShortcutClaim,
	type WorkbenchStarHintModel,
	type WorkbenchTerminalActionShortcutLabels,
	type WorkbenchTerminalSurface,
	type WorkbenchTerminalLastLines,
	type WorkbenchUpdatedVersion,
	type WorkbenchWebPages,
	type WorkbenchWorkspaceLocationSource,
	useWorkbenchConfiguredCommandKeys,
	useWorkbenchSettingsFileDoor,
} from '../workbench';
import type { WorkbenchLayoutStorage } from '../workbench-layout-storage';
import type { DesktopFileHostPort, FileSessionPort } from '../file-session';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { ApplicationLocaleController } from '../application-locale';
import { createBrowserLocalFontCatalog } from '../browser-local-fonts';
import {
	keyboardShortcutClaims,
	type KeyboardShortcutSettingsController,
	useKeyboardShortcutSettings,
} from '../keyboard-shortcuts';
import {
	PROJECTED_TERMINAL_SHORTCUTS,
	formatProjectedTerminalActionShortcut,
} from '../projected-terminal-keyboard-shortcuts';
import type { TerminalSettingsController } from '../terminal-settings';
import type { TerminalInteractionSettingsController } from '../terminal-interaction-settings';
import type { TerminalFeedbackSettingsController } from '../terminal-feedback-settings';
import type { MacosTerminalInputSettingsController } from '../macos-terminal-input-settings';
import {
	ColorThemeQuickPick,
	listTerminalSettingsForSearch,
	MachineAddDialog,
	MachineLoginDialog,
	MachineLoginOfferDialog,
	TerminalSettingsSurface,
	type TerminalSettingsAbout,
	type TerminalSettingsMachines,
} from '../terminal-settings-surface';
import { isSettingsFileReadOnly } from '../user-settings';
import type { TerminalLaunchProfileControl } from '../terminal-launch-profile-control';
import type { TerminalDefaultSettingsControl } from '../terminal-default-settings-control';

import { useMachineAddReports } from './hooks/useMachineAddReports';
import { useWebApplication } from './hooks/useWebApplication';
import styles from './WebApplication.module.css';

/** Desktop and capable browsers list installed fonts the same way; others type a family. */
const BROWSER_LOCAL_FONT_CATALOG = createBrowserLocalFontCatalog();
const ORCHBEE_INSTALL_URL = 'https://orchbee.com/#install';
/** Where a person asks for another Agent's routine confirmations to be answered. */
const ORCHBEE_ISSUES_URL = 'https://github.com/i-need-token/orchbee/issues';
/** The terminal Actions whose keys the Workbench's menus show. */
const LABELED_TERMINAL_ACTION_IDS = Object.freeze([
	PROJECTED_TERMINAL_SHORTCUTS.clear.actionId,
	PROJECTED_TERMINAL_SHORTCUTS.copySelection.actionId,
	PROJECTED_TERMINAL_SHORTCUTS.findOpen.actionId,
	PROJECTED_TERMINAL_SHORTCUTS.paste.actionId,
	PROJECTED_TERMINAL_SHORTCUTS.selectAll.actionId,
] as const);

export interface WebApplicationProps {
	readonly actionRuntime: ActionRuntime;
	readonly applicationLocaleController: ApplicationLocaleController;
	readonly agentNameSource?: WorkbenchAgentNameSource | undefined;
	readonly agentObservationSource?: WorkbenchAgentSource | undefined;
	readonly authority: WorkbenchAuthority;
	/**
	 * What this window is, which Settings' About shows and a person's report names; a served Web Client
	 * has none.
	 */
	readonly clientBuild?: WorkbenchClientBuild | undefined;
	/** A newer version the Desktop window can switch to; a served Web Client has none. */
	readonly clientUpdate?: WorkbenchClientUpdate | undefined;
	/** The build the sidebar marks; a release window and a served Web Client have none. */
	readonly environmentMarker?: WorkbenchEnvironmentMarker | undefined;
	/**
	 * The File Bar, which a window that offers it loads before it shows this application; without it
	 * neither the Workbench nor Settings shows the File Bar.
	 */
	readonly fileBarHost?: WorkbenchFileBarHost | undefined;
	/** What only Desktop does for the File Bar; absent outside Desktop. */
	readonly desktopFileHost?: DesktopFileHostPort | undefined;
	/** Where the File Bar's file sessions come from, which the Workbench follows. */
	readonly fileSessionPort?: FileSessionPort | undefined;
	readonly keyboardShortcutSettingsController: KeyboardShortcutSettingsController;
	readonly layoutStorage?: WorkbenchLayoutStorage | undefined;
	readonly macosTerminalInputSettingsController?: MacosTerminalInputSettingsController | undefined;
	/** Settings › Machines, where the window offers saved machines. */
	readonly machines?: TerminalSettingsMachines | undefined;
	readonly navigation?: WorkbenchNavigationPort | undefined;
	/** Opens an external HTTPS link in the person's browser; absent where no external browser port is wired. */
	readonly openExternal?: ((target: string) => void) | undefined;
	/** Other machines' Workspaces, which the sidebar lists where the window holds several Sessions. */
	readonly otherMachines?: WorkbenchOtherMachines | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly projectFolderAcquisition?: WorkbenchProjectFolderAcquisition | undefined;
	/** This computer's Sessions, which the Session switcher lists; without them it shows none. */
	readonly sessions?: WorkbenchSessions | undefined;

	readonly shortcutPlatform: WorkbenchShortcutPlatform;
	/** The one-time hint that asks for a star, where the window shares a record of the days it is used. */
	readonly starHint?: WorkbenchStarHintModel | undefined;
	readonly subscribeAgentNavigation?: WorkbenchAgentNavigationSubscription | undefined;

	readonly terminalSettingsController: TerminalSettingsController;
	readonly terminalInteractionSettingsController?:
		| TerminalInteractionSettingsController
		| undefined;
	readonly terminalFeedbackSettingsController?: TerminalFeedbackSettingsController | undefined;
	readonly terminalLaunchProfileClient?: TerminalLaunchProfileControl | undefined;
	readonly terminalDefaultSettingsControl?: TerminalDefaultSettingsControl | undefined;
	readonly terminalLastLines?: WorkbenchTerminalLastLines | undefined;
	readonly terminalSurface?: WorkbenchTerminalSurface | undefined;
	/** The version this device was just updated to, which the window says once. */
	readonly updatedVersion?: WorkbenchUpdatedVersion | undefined;
	/** Desktop's web pages, which show in their Panels; without them a page shows as its card. */
	readonly webPages?: WorkbenchWebPages | undefined;
	readonly workspaceLocationSource?: WorkbenchWorkspaceLocationSource | undefined;
}

// Every route change renders the router's matches again while the application's inputs keep
// their identity, so a Tab or Workspace switch stops here instead of rendering the whole window.
export const WebApplication = React.memo(function WebApplication({
	actionRuntime,
	applicationLocaleController,
	agentNameSource,
	agentObservationSource,
	authority,
	clientBuild,
	clientUpdate,
	desktopFileHost,
	environmentMarker,
	fileBarHost,
	fileSessionPort,
	keyboardShortcutSettingsController,
	layoutStorage,
	macosTerminalInputSettingsController,
	machines,
	navigation,
	openExternal,
	otherMachines,
	projectWorkspaceRuntime,
	projectFolderAcquisition,
	sessions,
	shortcutPlatform,
	starHint,
	subscribeAgentNavigation,
	terminalSettingsController,
	terminalInteractionSettingsController,
	terminalFeedbackSettingsController,
	terminalLaunchProfileClient,
	terminalDefaultSettingsControl,
	terminalLastLines,
	terminalSurface,
	updatedVersion,
	webPages,
	workspaceLocationSource,
}: WebApplicationProps): React.ReactNode {
	const view = useWebApplication({
		findActiveTerminal: () => findActiveTerminalFocusTarget(projectWorkspaceRuntime),
		focusActivePage: () => focusActiveWebPage(projectWorkspaceRuntime),
		terminalSettingsController,
	});
	const intl = useOrchbeeIntl();
	// Settings sits beside the Workbench, so Update and Star on GitHub register in this scope, which
	// both reach.
	const hostActionScope = React.useMemo(
		() => actionRuntime.createScope('web-application'),
		[actionRuntime],
	);
	const settingsFileDoor = useWorkbenchSettingsFileDoor(
		actionRuntime,
		hostActionScope,
		view.settingsOpen,
	);
	// The file shows in the Workbench, which takes the keys only once Settings has left it.
	const openSettingsFile = useMemoizedFn(
		(...place: Parameters<NonNullable<typeof settingsFileDoor>>): void => {
			view.closeSettings();
			settingsFileDoor?.(...place);
		},
	);
	const [aboutUpdateFailureCount, setAboutUpdateFailureCount] = React.useState(0);
	const [wasSettingsOpen, setWasSettingsOpen] = React.useState(view.settingsOpen);
	if (wasSettingsOpen !== view.settingsOpen) {
		setWasSettingsOpen(view.settingsOpen);
		if (view.settingsOpen) setAboutUpdateFailureCount(0);
	}
	const requestAgent = React.useMemo(
		() => (openExternal === undefined ? undefined : () => openExternal(ORCHBEE_ISSUES_URL)),
		[openExternal],
	);
	// About says the Workbench's notice of the terminals left and opens its list, as the status line does.
	const [terminalsLeft] = React.useState(() => new WorkbenchTerminalsLeftChannel());
	const about = React.useMemo<TerminalSettingsAbout>(
		() => ({
			build: clientBuild?.distribution ?? null,
			check: clientUpdate?.check,
			downloadInstaller:
				openExternal === undefined ? undefined : () => openExternal(ORCHBEE_INSTALL_URL),
			offer: clientUpdate,
			starRepository:
				openExternal === undefined
					? undefined
					: () => invokeWorkbenchRepositoryStar(actionRuntime, hostActionScope),
			terminalsLeft,
			update: () =>
				invokeWorkbenchClientUpdate(actionRuntime, hostActionScope, {
					onUnavailable: () => setAboutUpdateFailureCount((count) => count + 1),
				}),
			updateFailureCount: aboutUpdateFailureCount,
			updatedFrom: updatedVersion?.since,
			version: clientBuild?.version ?? null,
		}),
		[
			aboutUpdateFailureCount,
			actionRuntime,
			clientBuild,
			clientUpdate,
			hostActionScope,
			openExternal,
			terminalsLeft,
			updatedVersion,
		],
	);
	const settingsFile = React.useSyncExternalStore(
		terminalSettingsController.userSettings.subscribe,
		terminalSettingsController.userSettings.getSnapshot,
		terminalSettingsController.userSettings.getSnapshot,
	);
	const fileBarOffered = fileBarHost !== undefined;
	const webPagesOffered = authority.webContents !== undefined;
	// The settings Settings shows, which Search lists with what each is set to.
	const searchSettings = React.useMemo(
		() =>
			listTerminalSettingsForSearch({
				about,
				colorThemes: terminalSettingsController.colorThemes,
				fileBarOffered,
				macosTerminalInputSettingsController,
				settings: settingsFile.snapshot,
				terminalDefaultSettingsControl,
				terminalFeedbackSettingsController,
				terminalInteractionSettingsController,
				terminalLaunchProfileClient,
				webPagesOffered,
			}),
		[
			about,
			fileBarOffered,
			macosTerminalInputSettingsController,
			settingsFile.snapshot,
			terminalDefaultSettingsControl,
			terminalFeedbackSettingsController,
			terminalInteractionSettingsController,
			terminalLaunchProfileClient,
			terminalSettingsController.colorThemes,
			webPagesOffered,
		],
	);
	const keyboardShortcuts = useKeyboardShortcutSettings(keyboardShortcutSettingsController);
	const shortcutClaims: readonly WorkbenchShortcutClaim[] = React.useMemo(
		() => keyboardShortcutClaims(keyboardShortcuts, intl),
		[intl, keyboardShortcuts],
	);
	const configuredCommandKeys = useWorkbenchConfiguredCommandKeys({
		claims: shortcutClaims,
		commands: authority.configuredCommands,
		platform: shortcutPlatform,
	});
	const machineReports = useMachineAddReports(machines);
	const focusTerminal = useMemoizedFn(() =>
		findActiveTerminalFocusTarget(projectWorkspaceRuntime)?.focus(),
	);
	const coversNothing = useMemoizedFn(() => false);
	// They stack with the Workbench's notices, or stand by themselves while Settings covers it.
	const machineCards = React.useMemo(
		() => (
			<WorkbenchNotificationCards
				isCovered={coversNothing}
				queue={machineReports}
				returnFocus={focusTerminal}
			/>
		),
		[coversNothing, focusTerminal, machineReports],
	);
	// A shortcut whose keys the person gave another shortcut shows none.
	const terminalActionShortcutLabels: WorkbenchTerminalActionShortcutLabels = Object.fromEntries(
		LABELED_TERMINAL_ACTION_IDS.flatMap((actionId) => {
			const label = formatProjectedTerminalActionShortcut(
				actionId,
				shortcutPlatform,
				keyboardShortcuts.bindings,
			);
			return label === null ? [] : [[actionId, label] as const];
		}),
	);
	return (
		<div className={styles['root']} ref={view.applicationReference}>
			<div
				className={styles['workbench']}
				data-slot='web-application-workbench'
				ref={view.workbenchReference}
			>
				<Workbench
					subscribeAgentNavigation={subscribeAgentNavigation}
					actionRuntime={actionRuntime}
					agentNameSource={agentNameSource}
					agentNotificationObserver={terminalFeedbackSettingsController}
					agentObservationSource={agentObservationSource}
					attachThemeSide={terminalSettingsController.attachSide}
					authority={authority}
					clientBuild={clientBuild}
					clientUpdate={clientUpdate}
					configuredCommandKeys={configuredCommandKeys}
					desktopFileHost={desktopFileHost}
					environmentMarker={environmentMarker}
					fileBarHost={fileBarHost}
					fileSessionPort={fileSessionPort}
					hostActionScope={hostActionScope}
					isShortcutScopeActive={!view.settingsOpen}
					layoutStorage={layoutStorage}
					navigation={navigation}
					onSettingOpen={view.onSettingOpen}
					onSettings={view.onSettings}
					onShortcuts={view.onShortcuts}
					onTerminalFontSizeChange={view.onTerminalFontSizeChange}
					openExternal={openExternal}
					preferencesUnreadable={
						!view.settingsOpen && isSettingsFileReadOnly(settingsFile.snapshot)
					}
					projectWorkspaceRuntime={projectWorkspaceRuntime}
					projectFolderAcquisition={projectFolderAcquisition}
					scopedShortcutBindings={keyboardShortcuts.scopedBindings}
					searchSettings={searchSettings}
					sessions={sessions}
					shortcutBindings={keyboardShortcuts.bindings}
					shortcutPlatform={shortcutPlatform}
					starHint={starHint}
					suppressClientUpdateFailureNotice={view.settingsOpen}
					terminalActionShortcutLabels={terminalActionShortcutLabels}
					terminalLastLines={terminalLastLines}
					terminalSurface={terminalSurface}
					terminalsLeft={terminalsLeft}
					userSettings={terminalSettingsController.userSettings}
					webPages={webPages}
					workspaceLocationSource={workspaceLocationSource}
					otherMachines={otherMachines}
					onManageMachines={machines === undefined ? undefined : view.openMachineSettings}
					onShowReleaseNotes={view.openReleaseNotes}
					updatedVersion={updatedVersion}
					notices={view.settingsOpen ? null : machineCards}
				/>
			</div>
			<TerminalSettingsSurface
				about={about}
				agentCatalog={authority.agentCatalog}
				requestAgent={requestAgent}
				applicationLocaleController={applicationLocaleController}
				controller={terminalSettingsController}
				fileBarOffered={fileBarOffered}
				fontCatalog={BROWSER_LOCAL_FONT_CATALOG}
				terminalInteractionSettingsController={terminalInteractionSettingsController}
				keyboardShortcutController={keyboardShortcutSettingsController}
				keyboardShortcutsTakenByConfiguredCommands={configuredCommandKeys.takenBy}
				keyboardShortcutPlatform={shortcutPlatform}
				macosTerminalInputSettingsController={macosTerminalInputSettingsController}
				machines={machines}
				onOpenSettingsFile={settingsFileDoor === undefined ? undefined : openSettingsFile}
				onRequestClose={view.closeSettings}
				selectFolder={
					projectFolderAcquisition === undefined
						? undefined
						: () => projectFolderAcquisition.selectExistingFolder()
				}
				terminalFeedbackSettingsController={terminalFeedbackSettingsController}
				terminalLaunchProfileClient={terminalLaunchProfileClient}
				terminalDefaultSettingsControl={terminalDefaultSettingsControl}
				webPagesOffered={webPagesOffered}
			/>
			<ColorThemeQuickPick controller={terminalSettingsController} />
			{view.settingsOpen ? <div className={styles['notices']}>{machineCards}</div> : null}
			{/* Before the login's dialog, which opens over it. */}
			{machines === undefined ? null : <MachineAddDialog machines={machines} />}
			{machines === undefined ? null : <MachineLoginDialog machines={machines} />}
			{machines === undefined ? null : <MachineLoginOfferDialog machines={machines} />}
		</div>
	);
});
