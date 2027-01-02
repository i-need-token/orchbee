import { ActionRuntime } from '@orchbee/actions';
import { createOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import {
	DEFAULT_TERMINAL_INTERACTION_CONFIGURATION_SOURCE,
	type ProjectedTerminalHistoryPosition,
	type ProjectedTerminalPresentationSnapshot,
	type TerminalInteractionConfigurationSource,
} from '@orchbee/terminal';
import {
	resolveActiveTerminalPresentationId,
	resolveTerminalMetadataObservation,
	WorkbenchProjectWorkspaceRuntime,
	type WorkbenchAgentNameSource,
	type WorkbenchAgentSource,
	type WorkbenchAuthority,
	type WorkbenchShortcutPlatform,
	type WorkbenchTerminalLastLines,
	type WorkbenchWorkspaceLocationSource,
} from '../../workbench';
import type { TerminalPresentationId, WorkbenchSnapshot } from '@orchbee/workbench-client-protocol';

import type { ApplicationLocaleSource } from '../../application-locale';
import type { FileSessionPort } from '../../file-session';
import { runApplicationCleanup } from '../../runApplicationCleanup';
import type { TerminalCompletionReminderObserver } from '../../terminal-feedback-settings';
import {
	DEFAULT_TERMINAL_INPUT_CONFIGURATION_SOURCE,
	type TerminalInputConfigurationSource,
} from '../../terminal-input-configuration';
import { ContainedClientFault, reportContainedClientFault } from '../contained-client-fault';
import type { ProjectedTerminalShortcutBindingSource } from '../projected-terminal-actions';
import type { ProjectedTerminalPlatformEffects } from '../projected-terminal-platform-effects';
import {
	agentImagePasteKey,
	DEFAULT_TERMINAL_PRESENTATION_CONFIGURATION_SOURCE,
	type TerminalAgentSystem,
	type TerminalPresentationConfigurationSource,
} from '../projected-terminal-renderer';
import {
	TerminalPresentationSnapshotCache,
	type ProjectedTerminalFailedDirectory,
	type ProjectedTerminalSurfaceCapability,
} from '../projected-terminal-surface';
import { type ServerConnection, followServerTerminalLastLine } from '../server-connection';
import { bindServerClientView } from './bindServerClientView';
import { bindServerConfiguredCommands } from './bindServerConfiguredCommands';
import { bindServerFocusControl } from './bindServerFocusControl';
import { bindServerWindowTitle, type ServerTitleWindow } from './bindServerWindowTitle';
import {
	createServerFilePlaces,
	createServerWorkbenchAuthority,
	createServerWorkspaceLocations,
	findServerPresentation,
	findServerPresentationMachine,
	findServerTerminalBinding,
	listServerTerminalBindings,
	mergeServerTerminalTitle,
	nameServerPublishedTitle,
	nameServerTerminalTitle,
	readServerPublishedTask,
	readServerTerminalTask,
	presentServerTerminalColors,
	projectServerSnapshot,
	serverHostColors,
	serverTerminalBindingKey,
	settledServerTerminalLifecycle,
	acknowledgeServerAgentCompletion,
	actOnServerAgentInterface,
	askServerAgentLookup,
	startServerAgentInTerminal,
	ServerAgentConfirmations,
	ServerAgentConversations,
	ServerAgentInterfaces,
	ServerAgentNameSource,
	ServerAgentCatalog,
	ServerMachineAgentCatalogs,
	ServerLeaving,
	ServerNavigationIcons,
	ServerPagesConfirmingLeave,
	ServerTerminalAgentSource,
	ServerTerminalEndObserver,
	ServerTerminalFiles,
	ServerTerminalLastLines,
	ServerTerminalProjectionClient,
	ServerProcesses,
	ServerQuotaResumes,
	ServerTerminalRuntime,
	ServerTerminalTitleSource,
	ServerUsage,
	type ServerAgentConversationsOptions,
	type OpenServerFileSessions,
	type ServerFileSessionOptions,
	type ServerLaunchProfileSource,
	type ServerMachineReturns,
	type ServerTerminalTitle,
	type ServerTerminalTitleCursor,
	type ServerTerminalColorsSource,
	type ServerWorkbenchSession,
} from '../server-workbench';
import {
	readWorkbenchFocusRecovery,
	readWorkbenchSessionView,
	writeWorkbenchFocusRecovery,
	writeWorkbenchSessionView,
	type WorkbenchFocusRecovery,
} from './workbench-focus-recovery-storage';
import {
	createReopenedWorkbenchView,
	readSessionView,
	type WorkbenchRelaunchPlace,
} from './workbench-session-view';

type ServerTerminalMetadata = Parameters<
	ProjectedTerminalSurfaceCapability['observeTerminalMetadata']
>[1];
type TerminalCurrentDirectory = ReturnType<
	typeof resolveTerminalMetadataObservation
>['currentDirectory'];

export interface ServerWorkbenchRuntime {
	readonly actionRuntime: ActionRuntime;
	/** The names the Server reports for those Agents, read as the TUI's Agent rows read them. */
	readonly agentNameSource: WorkbenchAgentNameSource;
	/** The Agents the Server observes in this session's terminals. */
	readonly agentObservationSource: WorkbenchAgentSource;
	readonly authority: WorkbenchAuthority;
	/** The Session's file sessions, present where the window offers the File Bar and it serves them. */
	readonly fileSessionPort: FileSessionPort | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	/** The last lines of the terminals the window's pictures in picture show. */
	readonly terminalLastLines: WorkbenchTerminalLastLines;
	readonly terminalSurfaceCapability: ProjectedTerminalSurfaceCapability;
	/** Each Workspace's branch or folder and divergence, read from the Server while shown. */
	readonly workspaceLocationSource: WorkbenchWorkspaceLocationSource;
	dispose(): void;
}

/** A runtime's file sessions: what opens them, which loads with the File Bar, and for what. */
interface ServerWorkbenchFileSessions extends Omit<
	ServerFileSessionOptions,
	'connection' | 'places'
> {
	readonly open: OpenServerFileSessions;
	/**
	 * When the saved machines come back online, which reopens what their Workspaces' file sessions
	 * lost; absent where the window saves none.
	 */
	readonly returns?: ServerMachineReturns | undefined;
}

/** What a Server offers a conversation view of an Agent's start, its commands and its end. */
interface ServerAgentOffers {
	readonly commandList: boolean;
	/** Types the person's Ctrl+C for them, tells when the next one ends the Agent, and takes that back. */
	readonly controlC: boolean;
	/** Holds a new conversation's start until its first message; only beside the two below. */
	readonly drafts: boolean;
	readonly earlierConversations: boolean;
	readonly startChoices: boolean;
	readonly startMessage: boolean;
}

const NO_AGENT_OFFERS: ServerAgentOffers = {
	commandList: false,
	controlC: false,
	drafts: false,
	earlierConversations: false,
	startChoices: false,
	startMessage: false,
};

export interface CreateServerWorkbenchRuntimeOptions {
	readonly applicationLocaleSource: ApplicationLocaleSource;
	readonly connection: ServerConnection;
	/** Windows: Ctrl+C copies a terminal selection before it can interrupt the program. */
	readonly ctrlCCopiesSelection?: boolean | undefined;
	/** Where New Workspace starts while the person works in no Workspace. */
	readonly defaultDirectory: string;
	/**
	 * Opens file sessions over the connection for the File Bar; absent where the window does not
	 * offer it or the Session's handshake lacks `files`.
	 */
	readonly fileSessions?: ServerWorkbenchFileSessions | undefined;
	readonly documentElement: Pick<HTMLElement, 'dir' | 'lang'> &
		Partial<Pick<HTMLElement, 'ownerDocument'>>;
	/** Where the window keeps what it shows and where its keys are, which a later window opens at. */
	readonly focusRecovery?: WorkbenchFocusRecovery | undefined;
	/**
	 * The person's home folder where the Server runs, which a Workspace folder under it shows as `~`;
	 * absent where this Client cannot know it.
	 */
	readonly homeDirectory?: string | undefined;
	/** The Session's saved launch profiles, which the New Tab button offers. */
	readonly launchProfiles?: ServerLaunchProfileSource | undefined;
	/** A publication this Client cannot read leaves it behind the Server, so it must stop. */
	readonly onPublicationFailure: (error: unknown) => void;
	/** Opens the Quit All confirmation, which a terminal offers once its Server gave up on it. */
	readonly quitAll?: (() => void) | undefined;
	readonly preferredLocales: readonly string[];
	/**
	 * Where a window relaunched by Update opens, which takes the place of the terminal it recovers;
	 * absent or null for every other start.
	 */
	readonly relaunchPlace?: WorkbenchRelaunchPlace | null | undefined;
	readonly session: ServerWorkbenchSession;
	readonly shortcutBindingSource?: ProjectedTerminalShortcutBindingSource | undefined;
	readonly shortcutPlatform: WorkbenchShortcutPlatform;
	/** What the window paints default-coded cells with, and the colors it reports to a terminal. */
	readonly terminalColorsSource?: ServerTerminalColorsSource | undefined;
	readonly terminalCompletionReminderObserver?: TerminalCompletionReminderObserver | undefined;
	readonly terminalHostName: string;
	readonly terminalInputConfigurationSource?: TerminalInputConfigurationSource | undefined;
	readonly terminalInteractionConfigurationSource?:
		| TerminalInteractionConfigurationSource
		| undefined;
	readonly terminalPlatformEffects?: ProjectedTerminalPlatformEffects | undefined;
	readonly terminalPresentationConfigurationSource?:
		| TerminalPresentationConfigurationSource
		| undefined;
	/**
	 * Whether the Session's Server takes a completion acknowledgement besides typed input, as its
	 * handshake answer lists `agent-completion-acknowledge`.
	 */
	readonly agentCompletionAcknowledgement?: boolean | undefined;
	/**
	 * Whether the Session's Server starts an Agent in a terminal that already runs, as its handshake
	 * answer lists `agent-typed-start`.
	 */
	readonly agentTypedStart?: boolean | undefined;
	/** The Session serves the Area commands, as {@link serverServesAreaCommands} decides. */
	readonly areaCommands?: boolean | undefined;
	/** The Session negotiated Agent starts and scoped closes for child terminals. */
	readonly childTerminalActions?: boolean | undefined;
	/**
	 * Whether the Session's Server opens a file in a new Panel beside another, as its handshake answer
	 * lists `file-content-split`. Without it, one asked for there opens in a Tab of its own.
	 */
	readonly fileContentSplit?: boolean | undefined;
	/**
	 * Whether the Session's Server keeps the kind of Client a view comes from, as its handshake answer
	 * lists `client-kind`; the window then names itself a Desktop window, which the CLI shows.
	 */
	readonly clientKind?: boolean | undefined;
	/**
	 * Whether the Session's Server changes the machine each level runs on, as its handshake answer
	 * lists `machine-placement`. Without it, no level offers Change machine.
	 */
	readonly machinePlacement?: boolean | undefined;
	/**
	 * Whether the Session's Server reads which terminals of a Workspace run something, as its
	 * handshake answer lists `workspace-idle`.
	 */
	readonly workspaceIdle?: boolean | undefined;
	/**
	 * Whether the Session's Server names another machine's home for a new Workspace beside one there,
	 * as its handshake answer lists `current-directory-home`.
	 */
	readonly machineHome?: boolean | undefined;
	/**
	 * Whether the Session's Server places a new worktree without a path by its `worktrees.path` rule,
	 * as its handshake answer lists `worktrees-path`.
	 */
	readonly worktreesPath?: boolean | undefined;
	/**
	 * Whether the Session's Server reads what removing a worktree would discard and deletes its branch
	 * on request, as its handshake answer lists `worktree-branch-removal`.
	 */
	readonly worktreeRemovalFacts?: boolean | undefined;
	/**
	 * Whether the Session's Server finds every repository in reach and works in several at once, as its
	 * handshake answer lists `worktree-sets`.
	 */
	readonly worktreeSets?: boolean | undefined;
	/**
	 * Whether the Session serves web pages, as its handshake answer lists `workbench-web-pages`, and
	 * with them the checked paste that carries a page's text into an Agent at work.
	 */
	readonly webPageCommands?: boolean | undefined;
	/** Whether those pages show files too, as the answer lists `workbench-local-pages`. */
	readonly localPages?: boolean | undefined;
	/**
	 * Whether the Session lists what runs in its terminals and keeps the page that shows it, as its
	 * handshake answer lists `workbench-processes`.
	 */
	readonly showsProcesses?: boolean | undefined;
	/**
	 * Whether the Session keeps the icons people choose for Projects and Workspaces, as its handshake
	 * answer lists `navigation-icons`. Without it, the window offers no chooser and shows each as it
	 * does without a choice.
	 */
	readonly navigationIcons?: boolean | undefined;
	/**
	 * Whether the Session asks its machines what their Agents used and keeps the page that shows it, as
	 * its handshake answer lists `workbench-usage`.
	 */
	readonly showsUsage?: boolean | undefined;
	/**
	 * Whether the Session's Server answers Agent confirmations, as its handshake answer lists
	 * `agent-confirmation`. Without it, the window neither reads nor changes them.
	 */
	readonly agentConfirmations?: boolean | undefined;
	/**
	 * Whether the Session tells what becomes of Agents at their usage limits, as its handshake answer
	 * lists `agent-quota-resume`.
	 */
	readonly quotaResumes?: boolean | undefined;
	/**
	 * Follows Agents' records where the Session's Server reads the conversations of its Agents, as
	 * its handshake answer lists `agent-conversation-record`, on other `machines` too where it lists
	 * `agent-conversation-machines`. Without it, no Panel offers a conversation.
	 */
	readonly agentConversations?:
		| Pick<ServerAgentConversationsOptions, 'followRecord' | 'machines' | 'remote'>
		| undefined;
	/**
	 * Whether the Session's Server reads its Agents' screens for a conversation view and acts on them
	 * for the person, as its handshake answer lists `agent-interface`. Without it, a conversation is
	 * only read, and shows what the Agent's record holds.
	 */
	readonly agentInterfaces?: boolean | undefined;
	/**
	 * What the Session's Server offers a conversation view of an Agent's start, its commands and its
	 * end, as its handshake answer lists `agent-start-choices`, `agent-start-message`,
	 * `agent-command-list`, `agent-earlier-conversations` and `agent-exit-hint`. Without one, the view
	 * does without it.
	 */
	readonly agentOffers?: ServerAgentOffers | undefined;
	/**
	 * Whether the Session's Server publishes `workbench.terminal-runtime`, as its handshake answer
	 * lists `terminal-runtime`. Without it, every terminal keeps its own recovery.
	 */
	readonly terminalRuntime?: boolean | undefined;
	/**
	 * Whether the Session's Server stores pasted and dropped files on the machine a terminal runs
	 * on, as its handshake answer lists `terminal-file-transfer`. Without it, a terminal on another
	 * machine gets this computer's paths and the image key, as before, and a conversation takes only
	 * files its Agent can read where they are.
	 */
	readonly terminalFileTransfer?: boolean | undefined;
	/**
	 * The name a machine is saved under, which a terminal its machine stopped names; absent where
	 * this window knows no saved machines.
	 */
	readonly machineLabel?: ((machine: string) => string | null) | undefined;
	/**
	 * What a terminal's status row offers while its machine needs an update, or this computer does:
	 * `update` asks for this computer's Orchbee on `machine`, and `updateThisComputer` opens About to
	 * check; absent where this window can ask for neither.
	 */
	readonly machineUpdates?:
		| {
				readonly update: (machine: string) => void;
				readonly updateThisComputer: () => void;
		  }
		| undefined;
	/**
	 * The Session switcher a terminal's status row offers while an older Session keeps the machine
	 * connections; absent where this window has no switcher.
	 */
	readonly sessionSwitch?: ProjectedTerminalSurfaceCapability['sessionSwitch'];
	/**
	 * This computer's operating system, which the Agents in its terminals run on: some paste a
	 * clipboard image on another key there.
	 */
	readonly system?: TerminalAgentSystem | undefined;
	/**
	 * The window named after the Session's title policy, as the TUI names its outer terminal; absent
	 * where this Client names no window.
	 */
	readonly titleWindow?: ServerTitleWindow | undefined;
}

/**
 * A Workbench whose shared state is whatever the Server published. Nothing here decides a terminal's
 * lifetime, so no local Presentation identity is ever consumed and first entry creates nothing.
 */
export function createServerWorkbenchRuntime({
	agentCompletionAcknowledgement = false,
	agentTypedStart = false,
	areaCommands = false,
	childTerminalActions = false,
	clientKind = false,
	fileContentSplit = false,
	machineHome = false,
	machinePlacement = false,
	workspaceIdle = false,
	worktreesPath = false,
	worktreeRemovalFacts = false,
	worktreeSets = false,
	webPageCommands = false,
	localPages = false,
	showsProcesses = false,
	navigationIcons = false,
	showsUsage = false,
	agentConfirmations = false,
	quotaResumes = false,
	agentConversations,
	agentInterfaces = false,
	agentOffers = NO_AGENT_OFFERS,
	applicationLocaleSource,
	connection,
	defaultDirectory,
	documentElement,
	fileSessions,
	focusRecovery,
	homeDirectory,
	launchProfiles,
	machineLabel,
	machineUpdates,
	sessionSwitch,
	onPublicationFailure,
	preferredLocales,
	quitAll,
	relaunchPlace,
	session,
	shortcutBindingSource,
	shortcutPlatform,
	ctrlCCopiesSelection = false,
	system,
	terminalColorsSource,
	terminalCompletionReminderObserver,
	terminalHostName,
	terminalInputConfigurationSource = DEFAULT_TERMINAL_INPUT_CONFIGURATION_SOURCE,
	terminalInteractionConfigurationSource = DEFAULT_TERMINAL_INTERACTION_CONFIGURATION_SOURCE,
	terminalPlatformEffects = {},
	terminalPresentationConfigurationSource = DEFAULT_TERMINAL_PRESENTATION_CONFIGURATION_SOURCE,
	terminalFileTransfer = false,
	terminalRuntime = false,
	titleWindow,
}: CreateServerWorkbenchRuntimeOptions): ServerWorkbenchRuntime {
	let disposed = false;
	let locale = applicationLocaleSource.current();
	let intl = createOrchbeeIntl(locale);
	const initialPublication = projectServerSnapshot(session.snapshot, intl);
	const actionRuntime = new ActionRuntime();
	const fileSessionPort =
		fileSessions === undefined
			? undefined
			: fileSessions.open({
					capabilities: fileSessions.capabilities,
					connection,
					places: createServerFilePlaces(session, fileSessions.returns),
					remote: fileSessions.remote,
					session: fileSessions.session,
				});
	const recoveredPlace = (): WorkbenchRelaunchPlace | null => {
		if (focusRecovery === undefined) return null;
		const presentationId = readWorkbenchFocusRecovery(focusRecovery.storage, focusRecovery.session);
		return presentationId === null ? null : { kind: 'terminal', presentationId };
	};
	const reopened = createReopenedWorkbenchView(
		initialPublication,
		focusRecovery === undefined
			? null
			: readWorkbenchSessionView(focusRecovery.storage, focusRecovery.session),
		relaunchPlace ?? recoveredPlace(),
	);
	const projectWorkspaceRuntime = new WorkbenchProjectWorkspaceRuntime({
		initialClientView: reopened.clientView,
		initialFocusedAreas: reopened.focusedAreas,
		initialPublication,
	});
	const boundTerminal = (presentationId: TerminalPresentationId): string | null => {
		const binding = findServerTerminalBinding(session.snapshot, presentationId);
		return binding === null ? null : serverTerminalBindingKey(binding);
	};
	// Each Presentation's title, from its mounted surface or from the titles the Server publishes for
	// every terminal, whichever arrived last for the terminal it shows.
	const titleCursors = new Map<TerminalPresentationId, ServerTerminalTitleCursor>();
	const applyTerminalTitle = (
		presentationId: TerminalPresentationId,
		currentDirectory: TerminalCurrentDirectory,
		title: ServerTerminalTitle | null,
	): void => {
		let naturalTask: string | null = null;
		let naturalTitle: string | null = null;
		// The Server already stripped what it published, so only a surface's own title is stripped.
		if (title?.published === true) {
			naturalTask = readServerPublishedTask(title.text);
			naturalTitle = nameServerPublishedTitle(title.text, intl);
		} else if (title !== null) {
			naturalTask = readServerTerminalTask(title.text);
			naturalTitle = nameServerTerminalTitle(title.text, intl);
		}
		projectWorkspaceRuntime.applyTerminalMetadataObservation(presentationId, {
			currentDirectory,
			naturalTask,
			naturalTitle,
		});
	};
	const mergeTerminalTitle = (
		presentationId: TerminalPresentationId,
		terminal: string | null,
		arrival: Parameters<typeof mergeServerTerminalTitle>[2],
	): void => {
		const { applied, cursor } = mergeServerTerminalTitle(
			titleCursors.get(presentationId),
			terminal,
			arrival,
		);
		if (cursor === undefined) return;
		titleCursors.set(presentationId, cursor);
		if (applied !== null) {
			applyTerminalTitle(presentationId, applied.currentDirectory, applied.title);
		}
	};
	// A publication can move a Presentation to another terminal, or remove it.
	const followTerminalTitles = (snapshot: WorkbenchSnapshot): void => {
		if (titleCursors.size === 0) return;
		const terminals = listServerTerminalBindings(snapshot);
		for (const presentationId of titleCursors.keys()) {
			const terminal = terminals.get(presentationId);
			if (terminal === undefined) {
				titleCursors.delete(presentationId);
			} else {
				mergeTerminalTitle(presentationId, terminal, { kind: 'terminal' });
			}
		}
	};
	const historyPositions = new Map<TerminalPresentationId, ProjectedTerminalHistoryPosition>();
	const forgetHistoryPositions = (snapshot: WorkbenchSnapshot): void => {
		if (historyPositions.size === 0) return;
		const terminals = listServerTerminalBindings(snapshot);
		for (const presentationId of historyPositions.keys()) {
			if (!terminals.has(presentationId)) historyPositions.delete(presentationId);
		}
	};
	const terminalEnds = new ServerTerminalEndObserver(
		() => session.snapshot,
		() => adoptPublication(session.snapshot),
	);
	const leaving = new ServerLeaving(
		() => session.snapshot,
		(returned) => {
			adoptPublication(session.snapshot);
			// A member that left took what its terminals reported with it, so it shows that again.
			if (returned) reapplyTerminalMetadata();
		},
	);
	const adoptPublication = (snapshot: WorkbenchSnapshot): void => {
		terminalEnds.prune(snapshot);
		leaving.prune(snapshot);
		try {
			projectWorkspaceRuntime.applyPublishedWorkbench(
				projectServerSnapshot(snapshot, intl, terminalEnds.ends, leaving),
			);
		} catch (error) {
			reportContainedClientFault(new ContainedClientFault('publication-apply', error));
			onPublicationFailure(error);
			return;
		}
		followTerminalTitles(snapshot);
		forgetHistoryPositions(snapshot);
	};
	const stopPublication = session.subscribe(adoptPublication);
	// Registered after the publication's own adoption, so each view it reports holds that publication.
	const clientView = bindServerClientView({
		areaCommands,
		clientKind,
		connection,
		runtime: projectWorkspaceRuntime,
		session,
	});
	const agentCatalog = new ServerAgentCatalog({
		connection,
		sessionId: session.snapshot.sessionId,
	});
	const machineAgentCatalogs =
		agentConversations?.machines === true
			? new ServerMachineAgentCatalogs({ connection, sessionId: session.snapshot.sessionId })
			: undefined;
	const configuredCommands = bindServerConfiguredCommands({
		clientView,
		connection,
		runtime: projectWorkspaceRuntime,
		session,
	});
	const pagesConfirmingLeave = webPageCommands
		? new ServerPagesConfirmingLeave({ connection, sessionId: session.snapshot.sessionId })
		: undefined;
	const agentObservationSource = new ServerTerminalAgentSource(connection, session);
	const confirmations = agentConfirmations
		? new ServerAgentConfirmations(connection, session)
		: undefined;
	const quotaResumeRows = quotaResumes ? new ServerQuotaResumes(connection, session) : undefined;
	const terminalRuntimeSource = terminalRuntime
		? new ServerTerminalRuntime({ connection, sessionId: session.snapshot.sessionId })
		: undefined;
	const conversations =
		agentConversations === undefined
			? undefined
			: new ServerAgentConversations({
					...agentConversations,
					connection,
					runtime: terminalRuntimeSource,
					session,
				});
	const interfaces = agentInterfaces
		? new ServerAgentInterfaces(connection, session, (presentationId, binding, geometry) =>
				projectionClient.resizeUnshown(
					presentationId,
					{ sessionId: session.snapshot.sessionId, ...binding },
					geometry,
				),
			)
		: undefined;
	const terminalFiles = terminalFileTransfer
		? new ServerTerminalFiles(connection, session)
		: undefined;
	const processes = showsProcesses ? new ServerProcesses(connection, session) : undefined;
	const navigationIconChoices = navigationIcons
		? new ServerNavigationIcons({ connection, session, sessionId: session.snapshot.sessionId })
		: undefined;
	const authority = createServerWorkbenchAuthority({
		areaCommands,
		childTerminalActions,
		fileContentSplit,
		machineHome,
		machinePlacement,
		workspaceIdle,
		worktreesPath,
		worktreeRemovalFacts,
		worktreeSets,
		pagesConfirmingLeave,
		localPages,
		processes,
		navigationIcons: navigationIconChoices,
		usage: showsUsage ? new ServerUsage(session) : undefined,
		acknowledgeAgentCompletion: agentCompletionAcknowledgement
			? (presentationId) => acknowledgeServerAgentCompletion(session, presentationId)
			: undefined,
		actOnAgentInterface: agentInterfaces
			? (presentationId, intent, known) =>
					actOnServerAgentInterface(session, presentationId, intent, known)
			: undefined,
		startAgentInTerminal: agentTypedStart
			? (presentationId, providerId) =>
					startServerAgentInTerminal(session, presentationId, providerId)
			: undefined,
		agentCatalog,
		machineAgentCatalogs,
		agentConfirmations: confirmations,
		agentConversations: conversations,
		// The Session lists drafts only beside a start's choices and first message, which drafts use, and
		// the Agent's interface tells how that message stands.
		agentDrafts:
			agentInterfaces && agentOffers.drafts && agentOffers.startChoices && agentOffers.startMessage,
		agentInterfaces: interfaces,
		agentInterfaceIntents: {
			commands: agentOffers.commandList,
			controlC: agentOffers.controlC,
			trust: agentOffers.startMessage,
		},
		agentLookups:
			agentOffers.startChoices || agentOffers.commandList || agentOffers.earlierConversations
				? {
						lookup: (lookup) => askServerAgentLookup(session, lookup),
						serves: {
							commands: agentOffers.commandList,
							conversations: agentOffers.earlierConversations,
							'start-options': agentOffers.startChoices,
						},
					}
				: undefined,
		configuredCommands: configuredCommands.commands,
		defaultDirectory,
		defaultWorkspaceLabel: () =>
			createOrchbeeIntl(applicationLocaleSource.current()).formatMessage(
				workbenchMessages.workspaceDefaultName,
			),
		focusedWorkspaceId: () => {
			const location = projectWorkspaceRuntime.getSnapshot().activeLocation;
			return location.kind === 'workspace' ? location.workspaceId : null;
		},
		...(launchProfiles === undefined ? {} : { launchProfiles }),
		leave: leaving,
		session,
		storeTerminalFile: terminalFiles?.store,
		...(terminalRuntimeSource === undefined
			? {}
			: {
					terminalStopped: (presentationId) =>
						terminalRuntimeSource.getStop(presentationId) !== null,
				}),
	});

	// A publication can replace the terminal a Panel shows and this Client can move its focus, so both
	// are watched, from the view the window starts with on; only a different terminal is written, and
	// none while the focused Panel shows a file or a page, where the record of the view says the place.
	let persistedPresentationId: TerminalPresentationId | null | undefined;
	const persistFocusRecovery = (): void => {
		if (focusRecovery === undefined) return;
		const presentationId = resolveActiveTerminalPresentationId(projectWorkspaceRuntime);
		if (presentationId === persistedPresentationId) return;
		if (writeWorkbenchFocusRecovery(focusRecovery.storage, focusRecovery.session, presentationId)) {
			persistedPresentationId = presentationId;
		}
	};
	let persistedView: string | undefined;
	const persistView = (): void => {
		if (focusRecovery === undefined) return;
		const view = readSessionView(projectWorkspaceRuntime);
		const serializedView = JSON.stringify(view);
		if (serializedView === persistedView) return;
		if (writeWorkbenchSessionView(focusRecovery.storage, focusRecovery.session, view)) {
			persistedView = serializedView;
		}
	};
	const stopFocusRecoveryTopologyObservation =
		focusRecovery === undefined
			? undefined
			: projectWorkspaceRuntime.subscribeTerminalTopology(persistFocusRecovery);
	const stopFocusRecoveryViewObservation =
		focusRecovery === undefined
			? undefined
			: projectWorkspaceRuntime.subscribeClientView(() => {
					persistFocusRecovery();
					persistView();
				});
	persistFocusRecovery();
	persistView();

	const projectionClient = new ServerTerminalProjectionClient(
		connection,
		() => session.snapshot,
		terminalColorsSource === undefined ? undefined : serverHostColors(terminalColorsSource),
		(presentationId, binding, settlement) => {
			terminalEnds.observe(presentationId, binding, settledServerTerminalLifecycle(settlement));
		},
	);
	const agentNameSource = new ServerAgentNameSource(connection, session, agentObservationSource);
	const terminalLastLines = new ServerTerminalLastLines(session, (binding, listener) =>
		followServerTerminalLastLine(connection, binding, listener),
	);
	const workspaceLocationSource = createServerWorkspaceLocations({
		homeDirectory: homeDirectory ?? null,
		session,
	});
	const presentationSnapshots =
		new TerminalPresentationSnapshotCache<ProjectedTerminalPresentationSnapshot>();
	// A revision only orders metadata of one terminal, and a Presentation can be bound to another.
	// The latest metadata stays so that a language change can name its title again.
	const metadataCursors = new Map<
		TerminalPresentationId,
		{
			readonly metadata: ServerTerminalMetadata;
			readonly revision: bigint;
			readonly terminal: string | null;
		}
	>();
	const reapplyTerminalMetadata = (): void => {
		for (const [presentationId, { shown }] of titleCursors) {
			const cursor = metadataCursors.get(presentationId);
			applyTerminalTitle(
				presentationId,
				cursor === undefined
					? { kind: 'ignored' }
					: resolveTerminalMetadataObservation(cursor.metadata, terminalHostName).currentDirectory,
				shown,
			);
		}
	};
	const titleSource = new ServerTerminalTitleSource(connection, session, (rows) => {
		if (disposed) return;
		const terminals = listServerTerminalBindings(session.snapshot);
		for (const { binding, presentationId, title } of rows) {
			mergeTerminalTitle(presentationId, terminals.get(presentationId) ?? null, {
				binding,
				kind: 'stream',
				title,
			});
		}
	});
	// The Server closes Agent streams while it replaces a lost Worker; serving again reopens them.
	let terminalRuntimeState = terminalRuntimeSource?.getSnapshot() ?? 'serving';
	const stopTerminalRuntimeObservation = terminalRuntimeSource?.subscribe(() => {
		const previous = terminalRuntimeState;
		terminalRuntimeState = terminalRuntimeSource.getSnapshot();
		if (disposed || previous === 'serving' || terminalRuntimeState !== 'serving') return;
		agentObservationSource.reopenClosed();
		confirmations?.reopenClosed();
		conversations?.reopenClosed();
		interfaces?.reopenClosed();
		processes?.reopenClosed();
		quotaResumeRows?.reopenClosed();
		titleSource.reopenClosed();
	});
	const windowTitle =
		titleWindow === undefined
			? null
			: bindServerWindowTitle({
					connection,
					runtime: projectWorkspaceRuntime,
					session,
					// As the TUI reads only the live frame, a terminal the Presentation no longer shows names
					// nothing.
					terminalTitle: (presentationId) => {
						const cursor = metadataCursors.get(presentationId);
						const terminal = boundTerminal(presentationId);
						if (cursor === undefined || terminal === null || cursor.terminal !== terminal) {
							return null;
						}
						const { naturalTitle } = resolveTerminalMetadataObservation(
							cursor.metadata,
							terminalHostName,
						);
						return naturalTitle === null ? null : nameServerTerminalTitle(naturalTitle, intl);
					},
					titleWindow,
				});
	const focusControl =
		titleWindow === undefined
			? null
			: bindServerFocusControl({
					readTarget: () => resolveActiveTerminalPresentationId(projectWorkspaceRuntime),
					subscribeNavigation: projectWorkspaceRuntime.subscribeNavigation,
					projectionClient,
					titleWindow,
					ownerDocument: documentElement.ownerDocument,
				});

	const stopLocaleObservation = applicationLocaleSource.subscribe(() => {
		const next = applicationLocaleSource.current();
		if (disposed || next === locale) return;
		locale = next;
		intl = createOrchbeeIntl(next);
		adoptPublication(session.snapshot);
		reapplyTerminalMetadata();
		windowTitle?.refresh();
	});
	const terminalSurfaceCapability: ProjectedTerminalSurfaceCapability = {
		agentObservationSource,
		applicationLocaleSource,
		documentElement,
		historyPositions,
		inputConfigurationSource: terminalInputConfigurationSource,
		interactionConfigurationSource: terminalInteractionConfigurationSource,
		observeTerminalMetadata: (presentationId, metadata) => {
			if (disposed) return;
			const terminal = boundTerminal(presentationId);
			const previous = metadataCursors.get(presentationId);
			if (previous?.terminal === terminal && previous.revision > metadata.revision) return;
			metadataCursors.set(presentationId, { metadata, revision: metadata.revision, terminal });
			const { currentDirectory, naturalTitle } = resolveTerminalMetadataObservation(
				metadata,
				terminalHostName,
			);
			mergeTerminalTitle(presentationId, terminal, {
				currentDirectory,
				kind: 'surface',
				title: naturalTitle,
			});
			windowTitle?.terminalTitleChanged(presentationId);
		},
		...(machineUpdates === undefined
			? {}
			: {
					machineUpdates: {
						// The machine the terminal runs on when the person presses Update.
						update: (presentationId) => {
							const machine = findServerPresentationMachine(session.snapshot, presentationId);
							if (machine !== null) machineUpdates.update(machine);
						},
						updateThisComputer: machineUpdates.updateThisComputer,
					},
				}),
		platformEffects: terminalPlatformEffects,
		preferredLocales,
		// The Server offers no Host theme transaction. As in the TUI, the window paints default-coded
		// cells in the selected theme's colors, and a terminal following its controller takes them too.
		presentationConfigurationSource: presentServerTerminalColors(
			terminalPresentationConfigurationSource,
			terminalColorsSource,
		),
		presentationSnapshots,
		projectionClient,
		quitAll,
		...(sessionSwitch === undefined ? {} : { sessionSwitch }),
		quotaResumes: quotaResumeRows,
		readTerminalPasteRoute: (presentationId) => {
			// Only a terminal on this computer opens its paths and reads its clipboard; one on another
			// machine gets copies of the files there where its Session stores them. The system another
			// machine runs is unknown here, so its Agent gets the common image key. A program that reads
			// pasted images itself, such as an Orchbee TUI reached over ssh, gets them wherever it runs.
			if (findServerPresentationMachine(session.snapshot, presentationId) !== null) {
				return {
					checkedPastes: webPageCommands,
					copiedFilePaths: false,
					imageKey: 'control+v',
					imagePasteEvents: terminalFileTransfer,
					transferFiles: terminalFileTransfer,
				};
			}
			const agent = agentObservationSource.getSnapshot().presentations.get(presentationId)?.agent;
			return {
				checkedPastes: webPageCommands,
				copiedFilePaths: true,
				imageKey: agentImagePasteKey(agent, system),
				imagePasteEvents: terminalFileTransfer,
				transferFiles: false,
			};
		},
		readTerminalLaunchFailure: (presentationId) => {
			const failure = findServerPresentation(session.snapshot, presentationId)?.launchFailure;
			if (failure === undefined) return null;
			if (failure.reason === 'directory-unavailable' && failure.directory !== undefined) {
				return {
					agentResume: failure.agentResume === true,
					directory: failure.directory,
					kind: 'directory-unavailable',
				};
			}
			if (failure.reason === 'ended-before-restart' && failure.end !== undefined) {
				return {
					directory: failure.directory ?? null,
					end: failure.end,
					kind: 'ended-before-restart',
				};
			}
			if (failure.cause === undefined || failure.directory === undefined) {
				return { directory: null, executable: failure.executable, kind: 'failed' };
			}
			// The machine the terminal was to run on, by the name the machines list shows.
			const machine = findServerPresentationMachine(session.snapshot, presentationId);
			let place: ProjectedTerminalFailedDirectory['machine'] = { kind: 'local' };
			if (machine !== null) {
				const label = machineLabel?.(machine) ?? null;
				place = label === null ? { kind: 'unnamed' } : { kind: 'named', label };
			}
			return {
				directory: { cause: failure.cause, machine: place, path: failure.directory },
				executable: failure.executable,
				kind: 'failed',
			};
		},
		...(shortcutBindingSource === undefined ? {} : { shortcutBindingSource }),
		shortcutPlatform,
		ctrlCCopiesSelection,
		...(terminalCompletionReminderObserver === undefined
			? {}
			: { terminalCompletionReminderObserver }),
		terminalRuntimeSource:
			terminalRuntimeSource === undefined
				? undefined
				: {
						getMachineLabel: (machine) => machineLabel?.(machine) ?? null,
						getMachineSnapshot: (presentationId) => {
							const machine = findServerPresentationMachine(session.snapshot, presentationId);
							return machine === null ? null : terminalRuntimeSource.getMachineState(machine);
						},
						getHolderSnapshot: (presentationId) => {
							const machine = findServerPresentationMachine(session.snapshot, presentationId);
							return machine === null ? null : terminalRuntimeSource.getHolder(machine);
						},
						getStopSnapshot: terminalRuntimeSource.getStop,
						getSnapshot: terminalRuntimeSource.getSnapshot,
						subscribe: terminalRuntimeSource.subscribe,
					},
	};

	return {
		actionRuntime,
		agentNameSource,
		agentObservationSource,
		authority,
		fileSessionPort,
		dispose: () => {
			if (disposed) return;
			disposed = true;
			metadataCursors.clear();
			titleCursors.clear();
			historyPositions.clear();
			presentationSnapshots.clear();
			runApplicationCleanup(
				[
					() => stopPublication(),
					() => fileSessionPort?.dispose(),
					() => agentCatalog.dispose(),
					() => machineAgentCatalogs?.dispose(),
					() => pagesConfirmingLeave?.dispose(),
					() => configuredCommands.dispose(),
					() => clientView?.dispose(),
					() => terminalEnds.dispose(),
					() => stopLocaleObservation(),
					() => windowTitle?.dispose(),
					() => focusControl?.dispose(),
					() => stopFocusRecoveryTopologyObservation?.(),
					() => stopFocusRecoveryViewObservation?.(),
					() => actionRuntime.dispose(),
					() => agentNameSource.dispose(),
					() => stopTerminalRuntimeObservation?.(),
					() => terminalRuntimeSource?.dispose(),
					() => processes?.dispose(),
					() => quotaResumeRows?.dispose(),
					() => navigationIconChoices?.dispose(),
					() => agentObservationSource.dispose(),
					() => confirmations?.dispose(),
					() => conversations?.dispose(),
					() => interfaces?.dispose(),
					() => terminalFiles?.dispose(),
					() => titleSource.dispose(),
					() => workspaceLocationSource.dispose(),
					() => terminalLastLines.dispose(),
					() => projectionClient.dispose(),
				],
				'Server Workbench runtime cleanup failed',
			);
		},
		projectWorkspaceRuntime,
		terminalLastLines,
		terminalSurfaceCapability,
		workspaceLocationSource,
	};
}
