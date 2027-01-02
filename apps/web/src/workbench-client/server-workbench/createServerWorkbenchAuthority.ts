import type { ActionResult } from '@orchbee/actions';
import type {
	WorkbenchAgentCatalogSource,
	WorkbenchMachineAgentCatalogs,
	WorkbenchAgentConfirmations,
	WorkbenchAgentConversations,
	WorkbenchAgentInterfaces,
	WorkbenchAgentLookups,
	WorkbenchAuthority,
	WorkbenchAuthorityChange,
	WorkbenchAuthorityContext,
	WorkbenchAuthorityCreation,
	WorkbenchAuthorityMachineChange,
	WorkbenchAuthorityPanelTerminalReceipt,
	WorkbenchAuthorityProjectReceipt,
	WorkbenchAuthoritySplitRatioChange,
	WorkbenchAuthorityTabReceipt,
	WorkbenchConfiguredCommands,
	WorkbenchAreaChangeReceipt,
	WorkbenchFileContentOpened,
	WorkbenchFocusedPanel,
	WorkbenchNavigationIcons,
	WorkbenchProcesses,
	WorkbenchProjectCreationReceipt,
	WorkbenchUsage,
} from '../../workbench';
import type {
	UserLaunchProfileCatalog,
	WorkbenchSnapshot,
} from '@orchbee/workbench-client-protocol';

import { handOverServerWorkbenchAction } from './handOverServerWorkbenchAction';
import { areaAction, areaChanged } from './server-workbench-areas';
import { readServerBusyTerminals } from './readServerBusyTerminals';
import { readServerCurrentDirectory } from './readServerCurrentDirectory';
import { readServerWorkbenchAction } from './readServerWorkbenchAction';
import { createServerWebContents } from './createServerWebContents';
import { submitServerMachineChange } from './submitServerMachineChange';
import { createServerWorkbenchClose } from './createServerWorkbenchClose';
import { createServerWorktrees } from './createServerWorktrees';
import { createServerAgentResumeNotices } from './createServerAgentResumeNotices';
import { createServerAgentDrafts } from './createServerAgentDrafts';
import { createServerAgentStartNotices } from './createServerAgentStartNotices';
import { createServerHeldRestores } from './createServerHeldRestores';
import { duplicateServerTabs } from './duplicateServerTabs';
import {
	SERVER_MINIMUM_SPLIT_PERCENT,
	changeServerSplitRatios,
	childTerminalCreateAction,
	childTerminalCreated,
	panelTerminalCreateAction,
	panelTerminalCreated,
} from './server-workbench-panels';
import { serverProfileLaunch, tabCreateAction, tabsChangeAction } from './server-workbench-tabs';
import type { ServerLeave } from './ServerLeaving';
import type { ServerPagesConfirmingLeave } from './ServerPagesConfirmingLeave';
import { serverWorkbenchResult } from './serverWorkbenchResult';
import {
	findServerChildTerminalMachine,
	findServerSplitMachine,
	namingServerRefusedMachine,
} from './server-refused-machine';
import {
	findServerContextMachine,
	findServerPresentation,
	findServerPresentationMachine,
	listServerPresentations,
} from './server-presentation-lookup';
import { shownPanelTerminal } from './shown-panel-terminal';
import type { ServerWorkbenchAction } from './ServerWorkbenchSession';
import {
	DEFAULT_TERMINAL_GEOMETRY,
	workspaceLaunchAction,
	type ServerWorkspacePlacement,
} from './workspace-launch';

/** The Session's saved launch profiles as Settings keeps them current. */
export interface ServerLaunchProfileSource {
	getSnapshot(): { readonly catalog: UserLaunchProfileCatalog };
	subscribe(listener: () => void): () => void;
}

interface ServerWorkbenchAuthorityOptions {
	/** The Session serves the Area commands, as {@link serverServesAreaCommands} decides. */
	readonly areaCommands?: boolean;
	readonly childTerminalActions?: boolean;
	/**
	 * The Session opens a file in a new Panel beside another, as its handshake answer lists
	 * `file-content-split`.
	 */
	readonly fileContentSplit?: boolean;
	/** The Session changes the machine each level runs on, as its handshake answer lists `machine-placement`. */
	readonly machinePlacement?: boolean;
	/** The Session reads which terminals of a Workspace run something, as its handshake answer lists `workspace-idle`. */
	readonly workspaceIdle?: boolean;
	/**
	 * The Session names another machine's home for a new Workspace beside one there, as its handshake
	 * answer lists `current-directory-home`.
	 */
	readonly machineHome?: boolean;
	/**
	 * The Session places a new worktree without a path by its `worktrees.path` rule, as its handshake
	 * answer lists `worktrees-path`.
	 */
	readonly worktreesPath?: boolean;
	/**
	 * The Session reads what removing a worktree would discard and deletes its branch on request, as
	 * its handshake answer lists `worktree-branch-removal`.
	 */
	readonly worktreeRemovalFacts?: boolean;
	/**
	 * The Session finds every repository in reach and works in several at once, as its handshake answer
	 * lists `worktree-sets`.
	 */
	readonly worktreeSets?: boolean;
	/**
	 * Present where the Session serves web pages, as its handshake answer lists `workbench-web-pages`:
	 * the pages it knows ask before they are left, which a close or a move then leaves once the person
	 * confirmed it.
	 */
	readonly pagesConfirmingLeave?: Pick<ServerPagesConfirmingLeave, 'watch'> | undefined;
	/** Whether those pages show files too, as the answer lists `workbench-local-pages`. */
	readonly localPages?: boolean;
	/** What runs in the Session's terminals, where the Session lists it. */
	readonly processes?: WorkbenchProcesses | undefined;
	/** The icons people chose for Projects and Workspaces, where the Session keeps them. */
	readonly navigationIcons?: WorkbenchNavigationIcons | undefined;
	/** What the Agents used on each machine, where the Session asks the machines for it. */
	readonly usage?: WorkbenchUsage | undefined;
	/** Absent where the Session takes no completion acknowledgement besides typed input. */
	readonly acknowledgeAgentCompletion?: WorkbenchAuthority['acknowledgeAgentCompletion'];
	/** Absent where the Session does not act on its Agents' screens for the person. */
	readonly actOnAgentInterface?: WorkbenchAuthority['actOnAgentInterface'];
	/** Absent where the Session starts no Agent in a terminal that already runs. */
	readonly startAgentInTerminal?: WorkbenchAuthority['startAgentInTerminal'];
	/** This computer's Agent catalog, which Start Agent reads over this window's connection. */
	readonly agentCatalog?: WorkbenchAgentCatalogSource | undefined;
	/** Absent where the Session tells only this computer's Agents. */
	readonly machineAgentCatalogs?: WorkbenchMachineAgentCatalogs | undefined;
	/** Absent where the Session does not answer Agent confirmations. */
	readonly agentConfirmations?: WorkbenchAgentConfirmations | undefined;
	/** Absent where the Session does not read the conversations of its Agents. */
	readonly agentConversations?: WorkbenchAgentConversations | undefined;
	/** Whether the Session holds an Agent's start as a draft until a person starts it. */
	readonly agentDrafts?: boolean | undefined;
	/** Absent where the Session does not read its Agents' screens for a conversation view. */
	readonly agentInterfaces?: WorkbenchAgentInterfaces | undefined;
	/** The intents beyond its usual ones that `actOnAgentInterface` takes. */
	readonly agentInterfaceIntents?: WorkbenchAuthority['agentInterfaceIntents'];
	/** Absent where the Session answers no lookup of what an Agent offers. */
	readonly agentLookups?: WorkbenchAgentLookups | undefined;
	/** Absent where this window publishes no view for a command to start from. */
	readonly configuredCommands?: WorkbenchConfiguredCommands | undefined;
	/** Where this Client works when nothing it shows names a directory. */
	readonly defaultDirectory: string;
	readonly defaultWorkspaceLabel: () => string;
	readonly focusedWorkspaceId: () => string | null;
	/** Without them, every Tab starts with the default launch profile. */
	readonly launchProfiles?: ServerLaunchProfileSource;
	/** Takes out of view what a followed close removes; absent where no close leaves early. */
	readonly leave?: ServerLeave | undefined;
	readonly session: Parameters<typeof createServerWorkbenchClose>[0];
	/** Absent where the Session keeps no file for a terminal on its machine. */
	readonly storeTerminalFile?: WorkbenchAuthority['storeTerminalFile'];
	/** Absent where this window reads no terminal-runtime stream naming the stops. */
	readonly terminalStopped?: WorkbenchAuthority['terminalStopped'];
}

/** Where a new Workspace opens: a folder, and the machine whose folder it is; null for this computer. */
interface WorkspacePlace {
	readonly directory: string;
	readonly machine: string | null;
}

/** A new Workspace's place beside another, with the home of its machine where the Server named it. */
interface BesidePlace extends WorkspacePlace {
	readonly home: string | null;
}

interface WorkspaceLaunchPlan extends WorkspacePlace {
	readonly label?: string | undefined;
	readonly placement: ServerWorkspacePlacement;
}

function placementIn(projectId: string | null): ServerWorkspacePlacement {
	return projectId === null ? { kind: 'ungrouped' } : { kind: 'project', projectId };
}

function changeAction(
	change: Exclude<
		WorkbenchAuthorityChange,
		WorkbenchAuthorityMachineChange | WorkbenchAuthoritySplitRatioChange
	>,
	snapshot: WorkbenchSnapshot,
): ServerWorkbenchAction | null {
	switch (change.type) {
		case 'panel-renamed':
			return readServerWorkbenchAction({
				kind: 'panel.rename',
				panelId: change.panelId,
				label: change.label,
				tabId: change.tabId,
				terminalContextId: change.terminalContextId,
			});
		case 'panel-moved':
			return readServerWorkbenchAction({
				direction: change.direction,
				kind: 'panel.move',
				panelId: change.panelId,
				tabId: change.tabId,
				targetPanelId: change.targetPanelId,
				terminalContextId: change.terminalContextId,
			});
		case 'panels-swapped':
			return readServerWorkbenchAction({
				kind: 'panel.swap',
				panelId: change.panelId,
				tabId: change.tabId,
				targetPanelId: change.targetPanelId,
				terminalContextId: change.terminalContextId,
			});
		case 'tab-renamed':
			return readServerWorkbenchAction({
				kind: 'tab.rename',
				label: change.label,
				tabId: change.tabId,
				terminalContextId: change.terminalContextId,
			});
		case 'tabs-changed':
			return tabsChangeAction(change, snapshot);
		case 'project-dissolved':
			return readServerWorkbenchAction({ kind: 'project.dissolve', projectId: change.projectId });
		case 'project-renamed':
			return readServerWorkbenchAction({
				kind: 'project.rename',
				label: change.name,
				projectId: change.projectId,
			});
		case 'project-reordered':
			return readServerWorkbenchAction({
				kind: 'navigation.configure',
				operation: {
					beforeProjectId: change.beforeProjectId,
					kind: 'move-project',
					projectId: change.projectId,
				},
			});
		case 'workspace-project-created':
			return readServerWorkbenchAction({
				kind: 'workspace.create-project',
				label: change.name,
				workspaceId: change.workspaceId,
			});
		case 'workspace-project-set':
			return readServerWorkbenchAction({
				kind: 'workspace.set-project',
				projectId: change.projectId,
				workspaceId: change.workspaceId,
			});
		case 'workspace-moved':
			return readServerWorkbenchAction({
				kind: 'navigation.configure',
				operation: {
					beforeWorkspaceId: change.beforeWorkspaceId,
					kind: 'move-workspace',
					projectId: change.projectId,
					workspaceId: change.workspaceId,
				},
			});
		case 'workspace-updated':
			return readServerWorkbenchAction({
				kind: 'workspace.rename',
				label: change.name,
				workspaceId: change.workspaceId,
			});
	}
}

/**
 * Places a level on a machine. The Server checks a terminal's change against no revision, so several
 * terminals start again at the same time.
 */
async function changeServerMachine(
	session: ServerWorkbenchAuthorityOptions['session'],
	context: WorkbenchAuthorityContext,
	change: WorkbenchAuthorityMachineChange,
): Promise<ActionResult<void>> {
	const submission = await submitServerMachineChange(
		session,
		() => handOverServerWorkbenchAction(context, machineSetAction(change)),
		{ together: change.level.kind === 'terminal' },
	);
	return namingServerRefusedMachine(
		serverWorkbenchResult<void>(context, submission, () => ({ kind: 'completed' })),
		change.machine,
	);
}

/**
 * The command that places a level on a machine. The machine goes as chosen, and the Server lets a
 * Tab follow its Workspace again when that is the Workspace's. A terminal starts again in a usable
 * first grid, which its surface then sizes to its Panel.
 */
function machineSetAction({
	level,
	machine,
	whenIdle,
}: WorkbenchAuthorityMachineChange): ServerWorkbenchAction | null {
	switch (level.kind) {
		case 'workspace':
			return readServerWorkbenchAction({
				kind: 'workspace.set-machine',
				machine,
				workspaceId: level.workspaceId,
			});
		case 'tab':
			return readServerWorkbenchAction({
				kind: 'tabs.configure',
				operation: { kind: 'set-machine', machine, tabId: level.tabId },
				terminalContextId: level.terminalContextId,
			});
		case 'terminal':
			return readServerWorkbenchAction({
				geometry: DEFAULT_TERMINAL_GEOMETRY,
				kind: whenIdle ? 'panel.set-machine-if-idle' : 'panel.set-machine',
				machine,
				panelId: level.panelId,
				...(level.presentationId === undefined ? {} : { presentationId: level.presentationId }),
				tabId: level.tabId,
				terminalContextId: level.terminalContextId,
			});
	}
}

/**
 * Where New Workspace opens beside another, otherwise where this Client works. It runs on that
 * Workspace's machine, and a folder names a place on one machine only, so the Server reads the
 * directory the focused Panel's terminal is in now when that Panel is the Workspace's and that
 * terminal runs there, otherwise the Workspace's first terminal; without an answer, the last
 * directory it followed or the Workspace's own stands in.
 */
async function defaultWorkspacePlace(
	session: ServerWorkbenchAuthorityOptions['session'],
	besideWorkspaceId: string | null,
	focusedPanel: WorkbenchFocusedPanel | null,
	defaultDirectory: string,
	machineHome: boolean,
): Promise<BesidePlace> {
	const { snapshot } = session;
	const workspace = snapshot.navigation.workspaces.find(
		(candidate) => candidate.workspaceId === besideWorkspaceId,
	);
	if (workspace === undefined) return { directory: defaultDirectory, home: null, machine: null };
	const primary = snapshot.navigation.directories.find(
		(directory) => directory.directoryId === workspace.primaryDirectoryId,
	);
	const machine = primary?.machine ?? null;
	// A focused Panel the Workspace no longer shows, or whose terminal runs on another machine, leaves
	// the read to its first terminal.
	const shown =
		focusedPanel === null || focusedPanel.workspaceId !== workspace.workspaceId
			? null
			: shownPanelTerminal(snapshot, workspace.workspaceId, focusedPanel);
	const panel =
		shown !== null && findServerPresentationMachine(snapshot, shown.presentationId) === machine
			? shown
			: null;
	// On another machine the Server also names its home, which stands in for a folder it no longer has.
	const observed = await readServerCurrentDirectory(
		session,
		workspace.workspaceId,
		panel ?? undefined,
		machine !== null && machineHome,
	);
	return {
		directory:
			observed?.directory ?? workspace.terminalDirectory ?? primary?.path ?? defaultDirectory,
		home: observed?.home ?? null,
		machine,
	};
}

function launchPlan(
	creation: WorkbenchAuthorityCreation,
	snapshot: WorkbenchSnapshot,
	defaultPlace: WorkspacePlace,
): WorkspaceLaunchPlan | null {
	switch (creation.type) {
		case 'workspace-created-at-path':
			return {
				directory: creation.path,
				label: creation.name,
				machine: creation.machine ?? null,
				placement: placementIn(creation.projectId),
			};
		case 'workspace-created': {
			const directory = snapshot.navigation.directories.find(
				(candidate) => candidate.directoryId === creation.directoryId,
			);
			if (directory === undefined) return null;
			return {
				directory: directory.path,
				machine: directory.machine ?? null,
				placement: placementIn(creation.projectId),
			};
		}
		case 'workspace-created-beside':
			return {
				...defaultPlace,
				placement: placementIn(creation.projectId),
			};
	}
}

/**
 * This Client's Workbench vocabulary, said to the Server. Every command is decided from the snapshot
 * it will name, one at a time, and a result settles once a publication carries what it reports. A
 * refused or unknown command is never repeated, so the person decides from what they can see. Only
 * a ratio goes again, when a commit elsewhere moved the revision and left the split as it was.
 */
export function createServerWorkbenchAuthority({
	areaCommands = false,
	childTerminalActions = false,
	acknowledgeAgentCompletion,
	actOnAgentInterface,
	startAgentInTerminal,
	agentCatalog,
	machineAgentCatalogs,
	agentConfirmations,
	agentConversations,
	agentDrafts = false,
	agentInterfaceIntents,
	agentInterfaces,
	agentLookups,
	configuredCommands,
	defaultDirectory,
	defaultWorkspaceLabel,
	fileContentSplit = false,
	focusedWorkspaceId,
	launchProfiles,
	leave,
	localPages = false,
	machineHome = false,
	machinePlacement = false,
	pagesConfirmingLeave,
	processes,
	navigationIcons,
	session,
	storeTerminalFile,
	terminalStopped,
	usage,
	workspaceIdle = false,
	worktreeRemovalFacts = false,
	worktreeSets = false,
	worktreesPath = false,
}: ServerWorkbenchAuthorityOptions): WorkbenchAuthority {
	return {
		...createServerWorkbenchClose(session, leave, {
			areaCommands,
			childTerminalActions,
			webPages: pagesConfirmingLeave !== undefined,
		}),
		areaCommands,
		...(areaCommands
			? {
					openFileContent: async (context, request) => {
						const { destination, editor, label, machine, path, workspaceId } = request;
						if (destination.kind === 'split' && !fileContentSplit) return { kind: 'unsupported' };
						const submission = await session.submit(() =>
							handOverServerWorkbenchAction(
								context,
								readServerWorkbenchAction({
									destination,
									editor,
									kind: 'content.file.open',
									label,
									machine,
									path,
									workspaceId,
								}),
							),
						);
						return serverWorkbenchResult<WorkbenchFileContentOpened>(
							context,
							submission,
							(outcome) =>
								outcome.kind === 'file-content-opened'
									? {
											kind: 'completed',
											value: {
												contentId: outcome.contentId,
												existing: outcome.existing === true,
												panelId: outcome.panelId,
												tabId: outcome.tabId,
												terminalContextId: outcome.terminalContextId,
											},
										}
									: { failure: { code: 'unexpected-outcome' }, kind: 'failed' },
						);
					},
					changeAreas: async (context, change) =>
						serverWorkbenchResult<WorkbenchAreaChangeReceipt>(
							context,
							await session.submit(() =>
								handOverServerWorkbenchAction(
									context,
									readServerWorkbenchAction(areaAction(change)),
								),
							),
							areaChanged,
						),
					updateFileContent: async (context, update) =>
						serverWorkbenchResult<void>(
							context,
							await session.submit(() =>
								handOverServerWorkbenchAction(
									context,
									readServerWorkbenchAction({ ...update, kind: 'content.file.update' }),
								),
							),
							() => ({ kind: 'completed' }),
						),
				}
			: {}),
		childTerminalActions,
		machinePlacement,
		...(workspaceIdle
			? { busyTerminals: (workspaceId) => readServerBusyTerminals(session, workspaceId) }
			: {}),
		...(pagesConfirmingLeave === undefined
			? {}
			: { webContents: createServerWebContents(session, pagesConfirmingLeave, localPages) }),
		...(processes === undefined ? {} : { processes }),
		...(navigationIcons === undefined ? {} : { navigationIcons }),
		...(usage === undefined ? {} : { usage }),
		...(acknowledgeAgentCompletion === undefined ? {} : { acknowledgeAgentCompletion }),
		...(actOnAgentInterface === undefined ? {} : { actOnAgentInterface }),
		...(startAgentInTerminal === undefined ? {} : { startAgentInTerminal }),
		...(agentCatalog === undefined ? {} : { agentCatalog }),
		...(machineAgentCatalogs === undefined ? {} : { machineAgentCatalogs }),
		...(agentConfirmations === undefined ? {} : { agentConfirmations }),
		...(agentConversations === undefined ? {} : { agentConversations }),
		...(agentDrafts ? { agentDrafts: createServerAgentDrafts(session) } : {}),
		...(agentInterfaces === undefined ? {} : { agentInterfaces }),
		...(agentInterfaceIntents === undefined ? {} : { agentInterfaceIntents }),
		...(agentLookups === undefined ? {} : { agentLookups }),
		...(configuredCommands === undefined ? {} : { configuredCommands }),
		...(storeTerminalFile === undefined ? {} : { storeTerminalFile }),
		...(terminalStopped === undefined ? {} : { terminalStopped }),
		...(launchProfiles === undefined
			? {}
			: {
					launchProfiles: {
						getSnapshot: () => launchProfiles.getSnapshot().catalog,
						subscribe: (listener) => launchProfiles.subscribe(listener),
					},
				}),
		minimumSplitPercent: SERVER_MINIMUM_SPLIT_PERCENT,
		change: async (context, change) => {
			switch (change.type) {
				case 'panel-size-adjusted':
				case 'panels-equalized':
				case 'split-ratio-set':
					return changeServerSplitRatios(session, context, change);
				case 'machine-set':
					return changeServerMachine(session, context, change);
				default:
					return serverWorkbenchResult<void>(
						context,
						await session.submit((snapshot) =>
							handOverServerWorkbenchAction(context, changeAction(change, snapshot)),
						),
						() => ({ kind: 'completed' }),
					);
			}
		},
		create: async (context, creation) => {
			// A read names no revision, so it is asked before the command's turn instead of in it.
			const defaultPlace =
				creation.type === 'workspace-created-beside'
					? await defaultWorkspacePlace(
							session,
							creation.workspaceId,
							creation.focusedPanel,
							defaultDirectory,
							machineHome,
						)
					: { directory: defaultDirectory, machine: null };
			let directory = '';
			let machine: string | null = null;
			const submission = await session.submit((snapshot) => {
				const plan = launchPlan(creation, snapshot, defaultPlace);
				if (plan === null) return null;
				directory = plan.directory;
				({ machine } = plan);
				return handOverServerWorkbenchAction(
					context,
					workspaceLaunchAction({
						directory: plan.directory,
						fallbackLabel: defaultWorkspaceLabel(),
						label: plan.label,
						machine: plan.machine,
						placement: plan.placement,
						snapshot,
					}),
				);
			});
			const result = serverWorkbenchResult<WorkbenchProjectCreationReceipt>(
				context,
				submission,
				(outcome) =>
					outcome.kind === 'workspace-launch-pending' || outcome.kind === 'workspace-launched'
						? {
								kind: 'completed',
								value: {
									directoryId: outcome.directoryId,
									path: directory,
									presentationId: outcome.presentationId,
									projectId: outcome.projectId,
									terminalContextId: outcome.terminalContextId,
									workspaceId: outcome.workspaceId,
								},
							}
						: { kind: 'completed' },
			);
			return namingServerRefusedMachine(result, machine);
		},
		createProject: async (context, name) =>
			serverWorkbenchResult<WorkbenchAuthorityProjectReceipt>(
				context,
				await session.submit(() =>
					handOverServerWorkbenchAction(
						context,
						readServerWorkbenchAction({ kind: 'project.create', label: name }),
					),
				),
				(outcome) =>
					outcome.kind === 'project-created'
						? { kind: 'completed', value: { projectId: outcome.projectId } }
						: { failure: { code: 'unexpected-outcome' }, kind: 'failed' },
			),
		createChildTerminal: async (context, creation) => {
			if (creation.agentStart !== undefined && !childTerminalActions)
				return { kind: 'unsupported' };
			const profileLaunch =
				creation.profile === undefined
					? { launch: undefined }
					: serverProfileLaunch(creation.profile, launchProfiles?.getSnapshot().catalog);
			if (profileLaunch === null) return { code: 'launch-profile-unavailable', kind: 'blocked' };
			let machine: string | null = null;
			const submission = await session.submit((snapshot) => {
				machine = findServerChildTerminalMachine(
					snapshot,
					creation.terminalContextId,
					creation.tabId,
					creation.panelId,
				);
				return handOverServerWorkbenchAction(
					context,
					childTerminalCreateAction(creation, snapshot, profileLaunch.launch),
				);
			});
			return namingServerRefusedMachine(
				serverWorkbenchResult<WorkbenchAuthorityPanelTerminalReceipt>(
					context,
					submission,
					childTerminalCreated,
				),
				machine,
			);
		},
		createPanelTerminal: async (context, creation) => {
			let machine: string | null = null;
			const submission = await session.submit((snapshot) => {
				machine = findServerSplitMachine(snapshot, creation.terminalContextId, creation.tabId);
				return handOverServerWorkbenchAction(
					context,
					panelTerminalCreateAction(creation, snapshot),
				);
			});
			return namingServerRefusedMachine(
				serverWorkbenchResult<WorkbenchAuthorityPanelTerminalReceipt>(
					context,
					submission,
					panelTerminalCreated,
				),
				machine,
			);
		},
		createTab: async (context, creation) => {
			const profileLaunch =
				creation.profile === undefined
					? { launch: undefined }
					: serverProfileLaunch(creation.profile, launchProfiles?.getSnapshot().catalog);
			if (profileLaunch === null) return { code: 'launch-profile-unavailable', kind: 'blocked' };
			let machine: string | null = null;
			const submission = await session.submit((snapshot) => {
				machine = findServerContextMachine(snapshot, creation.terminalContextId);
				return handOverServerWorkbenchAction(
					context,
					tabCreateAction(creation, snapshot, profileLaunch.launch),
				);
			});
			const result = serverWorkbenchResult<WorkbenchAuthorityTabReceipt>(
				context,
				submission,
				(outcome) =>
					outcome.kind === 'tab-create-pending' || outcome.kind === 'tab-created'
						? {
								kind: 'completed',
								value: {
									tabId: outcome.tabId,
									terminalContextId: outcome.terminalContextId,
									terminalStarted:
										outcome.kind === 'tab-created' && outcome.terminalOutcome.kind === 'started',
								},
							}
						: { kind: 'completed' },
			);
			return namingServerRefusedMachine(result, machine);
		},
		duplicateTabs: (context, duplication) => duplicateServerTabs(session, context, duplication),
		agentResumeNotices: createServerAgentResumeNotices(session),
		agentStartNotices: createServerAgentStartNotices(session),
		heldRestores: createServerHeldRestores(session),
		...(machinePlacement
			? {
					otherMachinePlace: async (focusedPanel) => {
						const place = await defaultWorkspacePlace(
							session,
							focusedWorkspaceId(),
							focusedPanel,
							defaultDirectory,
							machineHome,
						);
						return place.machine === null ? null : { ...place, machine: place.machine };
					},
				}
			: {}),
		terminalDirectory: async (workspaceId, panel) => {
			// A draft's Agent, which has no terminal yet, starts in the folder the draft names, if any.
			const { agentDraft } = findServerPresentation(session.snapshot, panel.presentationId) ?? {};
			if (typeof agentDraft?.directory === 'string') return agentDraft.directory;
			return (await readServerCurrentDirectory(session, workspaceId, panel))?.directory ?? null;
		},
		terminalPresentation: (terminalId) =>
			listServerPresentations(session.snapshot).find(
				(presentation) => presentation.binding?.terminalId === terminalId,
			)?.presentationId ?? null,
		worktrees: createServerWorktrees(session, {
			findsRepositories: worktreeSets,
			placesByRule: worktreesPath,
			readsRemovalFacts: worktreeRemovalFacts,
		}),
	};
}
