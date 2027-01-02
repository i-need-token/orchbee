import {
	createTypedActionRuntime,
	defineAction,
	noActionInput,
	type ActionCatalogId,
	type ActionAvailability,
	type ActionExecution,
	type ActionInputFor,
	type ActionInvocation,
	type ActionInvocationSource,
	type ActionOutputFor,
	type ActionRuntime,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { workbenchMessages, workbenchTabMessages } from '@orchbee/i18n';
import type { TabStripOrientation } from '@orchbee/tab-strip';
import * as React from 'react';

import type { ProjectWorkspaceState } from '../../project-workspace';
import { registerWorkbenchProjectWorkspaceActions } from '../actions/registerWorkbenchProjectWorkspaceActions';
import { registerWorkbenchAgentConfirmationAction } from '../actions/registerWorkbenchAgentConfirmationAction';
import { registerWorkbenchAgentPanelViewAction } from '../actions/registerWorkbenchAgentPanelViewAction';
import { registerWorkbenchAgentNavigationAction } from '../actions/registerWorkbenchAgentNavigationAction';
import { registerWorkbenchAgentStartActions } from '../actions/registerWorkbenchAgentStartActions';
import { registerWorkbenchTerminalAgentStartAction } from '../actions/registerWorkbenchTerminalAgentStartAction';
import { registerWorkbenchChildTerminalAction } from '../actions/registerWorkbenchChildTerminalAction';
import { registerWorkbenchConfiguredCommandActions } from '../actions/registerWorkbenchConfiguredCommandActions';
import { registerWorkbenchActiveTerminalActions } from '../actions/registerWorkbenchActiveTerminalActions';
import { registerWorkbenchActiveTabActions } from '../actions/registerWorkbenchActiveTabActions';
import { registerWorkbenchTabCloseConfirmedAction } from '../actions/registerWorkbenchTabCloseConfirmedAction';
import { registerWorkbenchAreaActions } from '../actions/registerWorkbenchAreaActions';
import type { WorkbenchAgentPanelViews } from '../model/WorkbenchAgentPanelViews';
import type { WorkbenchDockedAreaReturn } from '../model/workbench-docked-layout';
import type { WorkbenchContentMoveMenu, WorkbenchTabMoveMenu } from '../model/WorkbenchMoveMenu';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchMaximizedAreas } from '../model/WorkbenchMaximizedAreas';
import type { WorkbenchHiddenDockedAreas } from '../model/WorkbenchHiddenDockedAreas';
import {
	registerWorkbenchTabTitleAction,
	type WorkbenchTabTitleEditorRequest,
} from '../actions/registerWorkbenchTabTitleAction';
import {
	registerWorkbenchPanelNameAction,
	type WorkbenchPanelNameEditorRequest,
} from '../actions/registerWorkbenchPanelNameAction';
import { registerWorkbenchPanelTargetCloseAction } from '../actions/registerWorkbenchPanelTargetCloseAction';
import { registerWorkbenchTabSelectionActions } from '../actions/registerWorkbenchTabSelectionActions';
import { registerWorkbenchFocusActions } from '../actions/registerWorkbenchFocusActions';
import { registerWorkbenchLastPanelAction } from '../actions/registerWorkbenchLastPanelAction';
import type { WorkbenchWorktreeFormRequest } from '../types/workbench-worktree-form';
import type { WorkbenchWorktreeRemovalRequest } from '../types/workbench-worktree-removal';
import type { WorkbenchMachineMovePorts } from '../actions/changeWorkspaceMachine';
import { registerWorkbenchMachineActions } from '../actions/registerWorkbenchMachineActions';
import { registerWorkbenchWorktreeActions } from '../actions/registerWorkbenchWorktreeActions';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchActionCatalog,
	type WorkbenchFileOverlayTabTargetInput,
	type WorkbenchSearchOpenInput,
	workbenchSearchOpenInput,
	workbenchSettingOpenInput,
	type WorkbenchTerminalCreateInput,
	workbenchTerminalCreateInput,
} from '../actions/workbench-action-ids';
import { workbenchActionNotAppliedDescriptor } from '../actions/workbenchActionNotAppliedDescriptor';
import {
	createWorkbenchFocusAfterTabClose,
	type WorkbenchFocusAfterTabClose,
} from '../actions/workbench-tab-close-focus';
import type { WorkbenchCloseQuestionOption } from '../model/createWorkbenchCloseQuestionOption';
import type { TerminalCloseImpact } from '../model/terminal-close-impact';
import { readDockedOwnViewInFront } from '../model/readDockedOwnViewInFront';
import { resolveWorkbenchRowInFront } from '../model/resolveWorkbenchRowInFront';
import { WorkbenchChildTerminalTrail } from '../model/WorkbenchChildTerminalTrail';
import { WorkbenchPanelFocusTrail } from '../model/WorkbenchPanelFocusTrail';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchWorktreeDefaultsKeeper } from '../model/createWorkbenchWorktreeDefaultsKeeper';
import type { WorkbenchAgentSource } from '../types/workbench-agent-observation';
import type {
	WorkbenchAgentStartMachine,
	WorkbenchAgentStartPlace,
} from '../types/workbench-agent-start';
import type {
	WorkbenchHostActionCallback,
	WorkbenchNavigationPort,
	WorkbenchSettingOpenCallback,
	WorkbenchTerminalFontSizeChange,
	WorkbenchTerminalFontSizeChangeCallback,
	WorkbenchTerminalCreateCallback,
} from '../types/workbench-host-actions';
import type { WorkbenchConfiguredCommandKeys } from '../model/workbench-configured-command-keys';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import type { WorkbenchConfiguredCommand } from '../types/workbench-configured-commands';
import type { WorkbenchFocusRouting } from '../types/workbench-focus-routing';
import type { WorkbenchLeaveWorkspaces } from '../types/workbench-leave-workspaces';
import type { WorkbenchOtherMachines } from '../types/workbench-other-machines';
import type { WorkbenchSearchFilter } from '../types/workbench-search';
import { agentCatalogOn, THIS_COMPUTER } from '../utils/agent-catalogs';
import { resolveWorkbenchTabRowFocus } from '../utils/workbench-focus-dom';
import { WORKBENCH_SHORTCUTS, type WorkbenchShortcutBinding } from '../utils/workbench-shortcuts';
import type { WorkbenchAuthorityNoticeView } from './useWorkbenchAuthorityNotice';

interface UseWorkbenchActionsOptions {
	readonly agentObservationSource?: WorkbenchAgentSource | undefined;
	/** What each Panel running an Agent shows, which the switch action changes. */
	readonly agentPanelViews: WorkbenchAgentPanelViews;
	/** Keep it stable across renders. */
	readonly agentStartMachine: WorkbenchAgentStartMachine;
	readonly authority: WorkbenchAuthority;
	/**
	 * Begins waiting for a Workspace that is being made, which the person goes to unless they have
	 * moved on meanwhile; keep it stable across renders.
	 */
	readonly beginWorkspaceActivation: () => (workspaceId: string) => void;
	/** The box the questions before closing offer; keep it stable across renders. */
	readonly closeQuestionOption: WorkbenchCloseQuestionOption;
	/** Which content's Move to menu the keyboard opened. */
	readonly contentMoveMenu: WorkbenchContentMoveMenu;
	/** Where the docked Areas this window floated whole stood. */
	readonly floatedAreas: Map<string, WorkbenchDockedAreaReturn>;
	/** Goes to a Workspace that is there already; keep it stable across renders. */
	readonly goToWorkspace: (workspaceId: string) => void;
	/** Which Tab's Move to menu the keyboard opened. */
	readonly tabMoveMenu: WorkbenchTabMoveMenu;
	/** Whether this window shows a layout's first Area of Tabs alone; keep it stable across renders. */
	readonly showsOneArea: () => boolean;
	/** How this window shows each Workspace's floating window. */
	readonly floatingWindows: WorkbenchFloatingWindows;
	/** The docked Area each Workspace shows over its whole layout in this window. */
	readonly maximizedAreas: WorkbenchMaximizedAreas;
	/** The docked Areas this window keeps out of view, which the Panel focus keys never cross into. */
	readonly hiddenDockedAreas: WorkbenchHiddenDockedAreas;
	/** The configured commands as the window last read them, and what its keys do with them. */
	readonly configuredCommandCatalog: readonly WorkbenchConfiguredCommand[];
	readonly configuredCommandKeys: WorkbenchConfiguredCommandKeys;
	readonly focusRouting: Pick<
		WorkbenchFocusRouting,
		'beginTerminalHandover' | 'focus' | 'getResolution'
	>;
	/** The localized sentence naming what a close ends; keep it stable across renders. */
	readonly formatCloseWarning: (impact: TerminalCloseImpact) => string;
	/** The host's scope, which the Workbench's own scope is created under; none for a standalone one. */
	readonly hostActionScope?: ActionScope | undefined;
	readonly isSidebarVisible: boolean;
	/** Saves what a New Branch form was asked to keep; keep it stable across renders. */
	readonly keepWorktreeDefaults: WorkbenchWorktreeDefaultsKeeper;
	/** Asks about what closing Workspaces would lose; keep it stable across renders. */
	readonly leaveWorkspaces?: WorkbenchLeaveWorkspaces | undefined;
	/** Takes along what is open in a Workspace that goes to another machine; keep it stable across renders. */
	readonly machineMove: WorkbenchMachineMovePorts;
	readonly navigation?: WorkbenchNavigationPort | undefined;
	readonly onNewTerminal: WorkbenchTerminalCreateCallback | undefined;
	readonly getNewTerminalAvailability?:
		| ((input: WorkbenchTerminalCreateInput) => ActionAvailability)
		| undefined;
	readonly openAgentStart: (places: readonly WorkbenchAgentStartPlace[]) => void;
	readonly openSearch: (input: WorkbenchSearchOpenInput) => void;
	/** The Search filters the window offers; a window that opens no files offers no Files. */
	readonly searchFilters: readonly WorkbenchSearchFilter[];
	readonly openTabTitleEditor: (request: WorkbenchTabTitleEditorRequest) => void;
	readonly openPanelNameEditor: (request: WorkbenchPanelNameEditorRequest) => void;
	readonly otherMachines?: WorkbenchOtherMachines | undefined;
	/** Opens Settings at a setting's row, which Search binds to each setting it lists. */
	readonly onSettingOpen?: WorkbenchSettingOpenCallback | undefined;
	readonly onSettings: WorkbenchHostActionCallback | undefined;
	readonly onShortcuts?: WorkbenchHostActionCallback | undefined;
	readonly onTerminalFontSizeChange?: WorkbenchTerminalFontSizeChangeCallback | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly projectWorkspaceState: ProjectWorkspaceState;
	/** Reports a refusal or failure of an Action a person invoked, unless a surface already said it. */
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	readonly runtime: ActionRuntime;
	/** How the strip lays out Tabs now, which names the place after the active Tab. */
	readonly tabStripOrientation: TabStripOrientation;
	readonly toggleSidebar: () => void;
	/** Opens the New Branch form; keep it stable across renders. */
	readonly requestWorktreeForm: WorkbenchWorktreeFormRequest;
	/** Asks before worktrees are removed; keep it stable across renders. */
	readonly requestWorktreeRemoval: WorkbenchWorktreeRemovalRequest;
	/**
	 * Called as a Workspace is about to close; what it returns is called once it has closed. Keep it
	 * stable across renders.
	 */
	readonly workspaceClosing: (workspaceId: string) => () => void;
}

interface WorkbenchActions {
	/** Where focus goes after a Tab close, read from the same Panel focus trail Last Panel uses. */
	readonly focusAfterTabClose: WorkbenchFocusAfterTabClose;
	readonly invoke: <Id extends ActionCatalogId<WorkbenchActionCatalog>>(
		actionId: Id,
		input: ActionInputFor<WorkbenchActionCatalog, Id>,
		source: ActionInvocationSource,
		details?: Pick<ActionInvocation, 'capabilities' | 'focus' | 'target'>,
	) => ActionExecution<ActionOutputFor<WorkbenchActionCatalog, Id>>;
	/** Runs an Action whose owner reports its own outcome, so no generic outcome notice is written. */
	readonly invokeSelfReporting: WorkbenchActions['invoke'];
	readonly invokeShortcut: (
		binding: WorkbenchShortcutBinding,
		source: ActionInvocationSource,
	) => boolean;
	/**
	 * Does what the close key does: closes the window's own view that shows over the layout, else what
	 * the Area with the window's keys shows; whether there was anything to close.
	 */
	readonly closeShown: (source: ActionInvocationSource) => boolean;
	readonly scope: ActionScope;
	/**
	 * What the functions above start Actions through. It refuses one that another adapter of the
	 * catalog registered, so whoever registers an Action they start does it here.
	 */
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

export function useWorkbenchActions({
	agentObservationSource,
	agentPanelViews,
	agentStartMachine,
	authority,
	beginWorkspaceActivation,
	closeQuestionOption,
	contentMoveMenu,
	floatedAreas,
	floatingWindows,
	goToWorkspace,
	hiddenDockedAreas,
	maximizedAreas,
	configuredCommandCatalog,
	configuredCommandKeys,
	focusRouting,
	formatCloseWarning,
	hostActionScope,
	isSidebarVisible,
	keepWorktreeDefaults,
	leaveWorkspaces,
	machineMove,
	navigation,
	onNewTerminal,
	getNewTerminalAvailability,
	openAgentStart,
	openSearch,
	openTabTitleEditor,
	openPanelNameEditor,
	otherMachines,
	onSettingOpen,
	onSettings,
	onShortcuts,
	onTerminalFontSizeChange,
	projectWorkspaceRuntime,
	projectWorkspaceState,
	reportActionOutcome,
	requestWorktreeForm,
	requestWorktreeRemoval,
	runtime,
	searchFilters,
	showsOneArea,
	tabMoveMenu,
	tabStripOrientation,
	toggleSidebar,
	workspaceClosing,
}: UseWorkbenchActionsOptions): WorkbenchActions {
	const scope = React.useMemo(
		() => runtime.createScope('workbench', hostActionScope ?? null),
		[hostActionScope, runtime],
	);
	const typedRuntime = React.useMemo(
		() => createTypedActionRuntime<WorkbenchActionCatalog>(runtime),
		[runtime],
	);
	// Outlives the registrations below, which re-run as the Workbench changes.
	const panelFocusTrail = React.useMemo(
		() => new WorkbenchPanelFocusTrail(projectWorkspaceRuntime),
		[projectWorkspaceRuntime],
	);
	React.useEffect(() => panelFocusTrail.observe(), [panelFocusTrail]);
	const childTerminalTrail = React.useMemo(
		() => new WorkbenchChildTerminalTrail(projectWorkspaceRuntime),
		[projectWorkspaceRuntime],
	);
	React.useEffect(() => childTerminalTrail.observe(), [childTerminalTrail]);
	const focusAfterTabClose = React.useMemo(
		() =>
			createWorkbenchFocusAfterTabClose({
				navigation,
				projectWorkspaceRuntime,
				trail: panelFocusTrail,
			}),
		[navigation, panelFocusTrail, projectWorkspaceRuntime],
	);

	React.useEffect(() => {
		const resolveCurrentDirectoryTarget = (context: Pick<ActionInvocation, 'target'>) =>
			context.target !== undefined && context.target.type !== 'panel'
				? ({ kind: 'unavailable', reason: 'panel-unavailable' } as const)
				: projectWorkspaceRuntime.resolveActiveTerminalCurrentDirectoryTarget(context.target?.id);
		const captureCurrentDirectoryTarget = (context: Pick<ActionInvocation, 'target'>) => {
			const resolution = resolveCurrentDirectoryTarget(context);
			return resolution.kind === 'ready' ? resolution.target : null;
		};
		const categoryNavigation = {
			id: 'navigation',
			title: workbenchMessages.actionCategoryNavigation,
		};
		const categoryTerminal = {
			id: 'terminal',
			title: workbenchMessages.actionCategoryTerminal,
		};
		const categoryView = {
			id: 'view',
			title: workbenchMessages.actionCategoryView,
		};
		const execution = {
			concurrency: 'parallel' as const,
			concurrencyKey: () => 'workbench',
			mode: 'foreground' as const,
		};
		// A host that wires no callback lacks the Action, so no surface offers it.
		const availabilityFor = (callback: unknown) => () =>
			callback === undefined ? { kind: 'hidden' as const } : { kind: 'enabled' as const };
		const handlerFor = (callback: WorkbenchHostActionCallback | undefined) => ({
			execute: (context: Parameters<WorkbenchHostActionCallback>[0]) => {
				if (callback === undefined) {
					return { kind: 'blocked' as const, code: 'host-capability-unavailable' };
				}
				return callback(context);
			},
		});
		const terminalFontSizeHandlerFor = (change: WorkbenchTerminalFontSizeChange) => ({
			execute: (context: Parameters<WorkbenchTerminalFontSizeChangeCallback>[0]) => {
				if (onTerminalFontSizeChange === undefined) {
					return { kind: 'blocked' as const, code: 'host-capability-unavailable' };
				}
				return onTerminalFontSizeChange(context, change);
			},
		});
		const registrations = [
			registerWorkbenchAgentConfirmationAction({
				confirmations: authority.agentConfirmations,
				scope,
				typedRuntime,
			}),
			registerWorkbenchAgentNavigationAction({
				navigation,
				projectWorkspaceRuntime,
				scope,
				source: agentObservationSource,
				typedRuntime,
			}),
			registerWorkbenchAgentPanelViewAction({
				beginTerminalHandover: focusRouting.beginTerminalHandover,
				conversations: authority.agentConversations,
				projectWorkspaceRuntime,
				scope,
				source: agentObservationSource,
				typedRuntime,
				views: agentPanelViews,
			}),
			...registerWorkbenchFocusActions({
				focusRouter: focusRouting,
				scope,
				typedRuntime,
			}),
			registerWorkbenchLastPanelAction({
				navigation,
				projectWorkspaceRuntime,
				scope,
				trail: panelFocusTrail,
				typedRuntime,
			}),
			registerWorkbenchChildTerminalAction({
				authority,
				beginTerminalHandover: focusRouting.beginTerminalHandover,
				otherMachines,
				projectWorkspaceRuntime,
				scope,
				typedRuntime,
			}),
			registerWorkbenchPanelNameAction({
				authority,
				openEditor: openPanelNameEditor,
				projectWorkspaceRuntime,
				scope,
				typedRuntime,
			}),
			...registerWorkbenchPanelTargetCloseAction({
				authority,
				closeQuestionOption,
				projectWorkspaceRuntime,
				scope,
				typedRuntime,
			}),
			registerWorkbenchTabTitleAction({
				authority,
				openEditor: openTabTitleEditor,
				projectWorkspaceRuntime,
				scope,
				typedRuntime,
			}),
			...registerWorkbenchActiveTabActions({
				rowInFront: () => resolveWorkbenchRowInFront(projectWorkspaceRuntime, floatingWindows),
				runtime,
				scope,
				tabStripOrientation,
				typedRuntime,
			}),
			...registerWorkbenchActiveTerminalActions({
				childTerminalTrail,
				hiddenDockedAreas,
				projectWorkspaceRuntime,
				runtime,
				scope,
				typedRuntime,
			}),
			...registerWorkbenchAreaActions({
				authority,
				beginTerminalHandover: focusRouting.beginTerminalHandover,
				contentMoveMenu,
				floatedAreas,
				floatingWindows,
				maximizedAreas,
				projectWorkspaceRuntime,
				scope,
				showsOneArea,
				tabMoveMenu,
				typedRuntime,
			}),
			...registerWorkbenchTabCloseConfirmedAction({
				authority,
				beginTerminalHandover: focusRouting.beginTerminalHandover,
				closeQuestionOption,
				focusAfterTabClose,
				formatCloseWarning,
				projectWorkspaceRuntime,
				scope,
				typedRuntime,
			}),
			...registerWorkbenchProjectWorkspaceActions({
				authority,
				beginTerminalHandover: focusRouting.beginTerminalHandover,
				leaveWorkspaces,
				navigation,
				projectWorkspaceRuntime,
				scope,
				typedRuntime,
				workspaceClosing,
			}),
			...(authority.agentCatalog === undefined
				? []
				: registerWorkbenchAgentStartActions({
						agentCatalog: authority.agentCatalog,
						authority,
						showsConversations: () =>
							authority.agentConversations !== undefined &&
							agentPanelViews.next() === 'conversation',
						beginTerminalHandover: focusRouting.beginTerminalHandover,
						machineOf: agentStartMachine,
						navigation,
						openAgentStart,
						projectWorkspaceRuntime,
						scope,
						typedRuntime,
					})),
			...(authority.agentCatalog === undefined || authority.startAgentInTerminal === undefined
				? []
				: [
						registerWorkbenchTerminalAgentStartAction({
							agentCatalogOf: (presentationId) =>
								agentCatalogOn(
									authority,
									otherMachines?.getSnapshot().placement?.levels.terminals[presentationId] ??
										THIS_COMPUTER,
								),
							scope,
							startAgentInTerminal: authority.startAgentInTerminal,
							typedRuntime,
						}),
					]),
			...(authority.machinePlacement === true
				? registerWorkbenchMachineActions({
						authority,
						leaveWorkspaces,
						machineMove,
						otherMachines,
						projectWorkspaceRuntime,
						scope,
						typedRuntime,
					})
				: []),
			...(authority.worktrees === undefined
				? []
				: registerWorkbenchWorktreeActions({
						beginWorkspaceActivation,
						goToWorkspace,
						keepWorktreeDefaults,
						leaveWorkspaces,
						projectWorkspaceRuntime,
						requestWorktreeForm,
						requestWorktreeRemoval,
						scope,
						typedRuntime,
						worktrees: authority.worktrees,
					})),
			...registerWorkbenchTabSelectionActions({
				rowInFront: () => resolveWorkbenchRowInFront(projectWorkspaceRuntime, floatingWindows),
				runtime,
				scope,
				typedRuntime,
			}),
			typedRuntime.register(
				scope,
				defineAction({
					category: categoryTerminal,
					execution: {
						concurrency: 'reject-duplicate',
						concurrencyKey: (input) =>
							`${input.groupId ?? 'ungrouped'}:${input.index ?? 'end'}:${input.profile?.id ?? 'default'}`,
						mode: 'foreground',
					},
					getAvailability: (_context, input) =>
						getNewTerminalAvailability?.(input) ?? availabilityFor(onNewTerminal)(),
					handler: {
						execute: (context, input) => {
							if (onNewTerminal === undefined) {
								return {
									code: 'host-capability-unavailable',
									kind: 'blocked',
								};
							}
							if (projectWorkspaceRuntime.getSnapshot().activeLocation.kind !== 'workspace') {
								// A Tab needs a Workspace, and creating one explicitly has its own owner.
								reportActionOutcome(
									context.source,
									() =>
										typedRuntime.execute(WORKBENCH_ACTION_IDS.createWorkspace, undefined, {
											scope,
											source: context.source,
										}),
									workbenchActionNotAppliedDescriptor(WORKBENCH_ACTION_IDS.createWorkspace),
								);
								return { kind: 'unchanged' };
							}
							return onNewTerminal(context, input);
						},
					},
					id: WORKBENCH_ACTION_IDS.createTerminal,
					input: workbenchTerminalCreateInput,
					title: workbenchMessages.newTerminal,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category: categoryTerminal,
					execution: {
						concurrency: 'serialize',
						concurrencyKey: () => 'current-directory-terminal-creation',
						mode: 'foreground',
					},
					getAvailability: (context) => {
						if (onNewTerminal === undefined) return { kind: 'hidden' };
						const resolution = resolveCurrentDirectoryTarget(context);
						return resolution.kind === 'ready' ? { kind: 'enabled' } : { kind: 'disabled' };
					},
					handler: {
						execute: (context) => {
							if (onNewTerminal === undefined) {
								return { code: 'host-capability-unavailable', kind: 'blocked' };
							}
							const target = captureCurrentDirectoryTarget(context);
							if (target === null) {
								return { code: 'terminal-current-directory-unavailable', kind: 'blocked' };
							}
							return onNewTerminal(context, {
								currentDirectoryTarget: target,
								groupId: null,
							});
						},
					},
					id: WORKBENCH_ACTION_IDS.createTerminalInCurrentDirectory,
					input: noActionInput,
					title: workbenchTabMessages.newTabCurrentDirectory,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category: categoryTerminal,
					execution,
					getAvailability: availabilityFor(onTerminalFontSizeChange),
					handler: terminalFontSizeHandlerFor('increase'),
					id: WORKBENCH_ACTION_IDS.increaseTerminalFontSize,
					input: noActionInput,
					title: workbenchMessages.terminalFontSizeIncrease,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category: categoryTerminal,
					execution,
					getAvailability: availabilityFor(onTerminalFontSizeChange),
					handler: terminalFontSizeHandlerFor('decrease'),
					id: WORKBENCH_ACTION_IDS.decreaseTerminalFontSize,
					input: noActionInput,
					title: workbenchMessages.terminalFontSizeDecrease,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category: categoryTerminal,
					execution,
					getAvailability: availabilityFor(onTerminalFontSizeChange),
					handler: terminalFontSizeHandlerFor('reset'),
					id: WORKBENCH_ACTION_IDS.resetTerminalFontSize,
					input: noActionInput,
					title: workbenchMessages.terminalFontSizeReset,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category: categoryNavigation,
					execution,
					// A filter the window does not offer has no key, list or row.
					getAvailability: (_context, input) =>
						searchFilters.includes(input.filter) ? { kind: 'enabled' } : { kind: 'hidden' },
					handler: {
						execute: (context, input) => {
							context.markCommitted();
							openSearch(input);
							return { kind: 'completed' };
						},
					},
					id: WORKBENCH_ACTION_IDS.openSearch,
					input: workbenchSearchOpenInput,
					title: workbenchMessages.search,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category: categoryNavigation,
					execution,
					getAvailability: availabilityFor(onSettings),
					handler: handlerFor(onSettings),
					id: WORKBENCH_ACTION_IDS.openSettings,
					input: noActionInput,
					title: workbenchMessages.settings,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category: categoryNavigation,
					execution,
					getAvailability: availabilityFor(onSettingOpen),
					// Search binds it to each setting it lists.
					getDiscoveryAvailability: availabilityFor(onSettingOpen),
					handler: {
						execute: (context, input) => {
							if (onSettingOpen === undefined) {
								return { kind: 'blocked' as const, code: 'host-capability-unavailable' };
							}
							return onSettingOpen(context, input.settingId, input.repository);
						},
					},
					id: WORKBENCH_ACTION_IDS.openSetting,
					input: workbenchSettingOpenInput,
					title: workbenchMessages.settingOpen,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category: categoryNavigation,
					execution,
					getAvailability: availabilityFor(onShortcuts),
					handler: handlerFor(onShortcuts),
					id: WORKBENCH_ACTION_IDS.openShortcuts,
					input: noActionInput,
					title: workbenchMessages.shortcuts,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category: categoryView,
					execution,
					getAvailability: () => ({ checked: isSidebarVisible, kind: 'enabled' }),
					handler: {
						execute: (context) => {
							context.markCommitted();
							toggleSidebar();
							return { kind: 'completed' };
						},
					},
					id: WORKBENCH_ACTION_IDS.toggleSidebar,
					input: noActionInput,
					title: workbenchMessages.toggleSidebar,
				}),
			),
		];
		// Re-registration notifies registry observers to resolve fresh availability; handlers read the
		// Runtime snapshot directly and never treat this render snapshot as execution authority.
		return () => {
			for (const registration of registrations) {
				registration.dispose();
			}
		};
	}, [
		agentObservationSource,
		agentPanelViews,
		agentStartMachine,
		authority,
		beginWorkspaceActivation,
		childTerminalTrail,
		closeQuestionOption,
		contentMoveMenu,
		floatedAreas,
		floatingWindows,
		goToWorkspace,
		hiddenDockedAreas,
		maximizedAreas,
		focusAfterTabClose,
		focusRouting,
		formatCloseWarning,
		isSidebarVisible,
		keepWorktreeDefaults,
		leaveWorkspaces,
		machineMove,
		navigation,
		getNewTerminalAvailability,
		onNewTerminal,
		onSettingOpen,
		onSettings,
		onShortcuts,
		onTerminalFontSizeChange,
		openAgentStart,
		openSearch,
		openTabTitleEditor,
		openPanelNameEditor,
		otherMachines,
		panelFocusTrail,
		projectWorkspaceRuntime,
		projectWorkspaceState,
		reportActionOutcome,
		requestWorktreeForm,
		requestWorktreeRemoval,
		runtime,
		searchFilters,
		scope,
		showsOneArea,
		tabMoveMenu,
		tabStripOrientation,
		toggleSidebar,
		typedRuntime,
		workspaceClosing,
	]);

	// Its own registration, so a changed list or key note registers the configured commands alone.
	const configuredCommands = authority.configuredCommands;
	React.useEffect(() => {
		if (configuredCommands === undefined) return;
		const registration = registerWorkbenchConfiguredCommandActions({
			catalog: configuredCommandCatalog,
			commands: configuredCommands,
			notes: configuredCommandKeys.notes,
			runtime,
			scope,
		});
		return () => registration.dispose();
	}, [configuredCommandCatalog, configuredCommandKeys, configuredCommands, runtime, scope]);

	const invokeSelfReporting = useMemoizedFn(
		<Id extends ActionCatalogId<WorkbenchActionCatalog>>(
			actionId: Id,
			input: ActionInputFor<WorkbenchActionCatalog, Id>,
			source: ActionInvocationSource,
			details?: Pick<ActionInvocation, 'capabilities' | 'focus' | 'target'>,
		) => typedRuntime.execute(actionId, input, { ...details, scope, source }),
	);
	const invoke = useMemoizedFn(
		<Id extends ActionCatalogId<WorkbenchActionCatalog>>(
			actionId: Id,
			input: ActionInputFor<WorkbenchActionCatalog, Id>,
			source: ActionInvocationSource,
			details?: Pick<ActionInvocation, 'capabilities' | 'focus' | 'target'>,
		) =>
			reportActionOutcome(
				source,
				() => typedRuntime.execute(actionId, input, { ...details, scope, source }),
				workbenchActionNotAppliedDescriptor(actionId),
			),
	);
	/**
	 * The view this window alone has that shows where the keys are: in its floating window over the
	 * layout, or in the row of the docked Area the keys act on; null for none.
	 */
	const ownViewInFront = (): WorkbenchFileOverlayTabTargetInput | null => {
		const { activeLocation } = projectWorkspaceRuntime.getSnapshot();
		if (activeLocation.kind !== 'workspace') return null;
		const { workspaceId } = activeLocation;
		const { front, mode, ownViews } = floatingWindows.of(workspaceId);
		const inFront =
			mode.kind === 'open' && front === 'own-views' && !floatingWindows.keysBeside(workspaceId);
		if (inFront && ownViews.shownId !== null) return { tabId: ownViews.shownId, workspaceId };
		return readDockedOwnViewInFront(projectWorkspaceRuntime, floatingWindows);
	};
	const closeShown = useMemoizedFn((source: ActionInvocationSource): boolean => {
		const invocation = { scope, source };
		const close = (actionId: string, input?: WorkbenchFileOverlayTabTargetInput): boolean => {
			const resolved = runtime.resolveAction(actionId, input, invocation);
			if (resolved?.availability.kind !== 'enabled') return false;
			reportActionOutcome(
				source,
				() => runtime.execute(actionId, input, invocation),
				workbenchActionNotAppliedDescriptor(actionId),
			);
			return true;
		};
		const ownView = ownViewInFront();
		return ownView === null
			? close(WORKBENCH_ACTION_IDS.closeActiveTerminal)
			: close(WORKBENCH_ACTION_IDS.closeFileOverlayTab, ownView);
	});
	const invokeShortcut = useMemoizedFn(
		(binding: WorkbenchShortcutBinding, source: ActionInvocationSource) => {
			const invocation = { scope, source };
			switch (binding.action) {
				case 'newTerminal': {
					const definition = WORKBENCH_SHORTCUTS.newTerminal;
					const input: WorkbenchTerminalCreateInput = definition.input;
					if (
						typedRuntime.resolveAction(definition.id, input, invocation)?.availability.kind !==
						'enabled'
					) {
						return false;
					}
					reportActionOutcome(
						source,
						() => typedRuntime.execute(definition.id, input, invocation),
						workbenchActionNotAppliedDescriptor(definition.id),
					);
					return true;
				}
				case 'actionsSearch':
				case 'search': {
					const definition = WORKBENCH_SHORTCUTS[binding.action];
					if (
						typedRuntime.resolveAction(definition.id, definition.input, invocation)?.availability
							.kind !== 'enabled'
					) {
						return false;
					}
					reportActionOutcome(
						source,
						() => typedRuntime.execute(definition.id, definition.input, invocation),
						workbenchActionNotAppliedDescriptor(definition.id),
					);
					return true;
				}
				case 'selectTab1':
				case 'selectTab2':
				case 'selectTab3':
				case 'selectTab4':
				case 'selectTab5':
				case 'selectTab6':
				case 'selectTab7':
				case 'selectTab8':
				case 'selectTab9':
				case 'focusPanel1':
				case 'focusPanel2':
				case 'focusPanel3':
				case 'focusPanel4':
				case 'focusPanel5':
				case 'focusPanel6':
				case 'focusPanel7':
				case 'focusPanel8':
				case 'focusPanel9':
				case 'focusPanel10': {
					const definition = WORKBENCH_SHORTCUTS[binding.action];
					if (
						typedRuntime.resolveAction(definition.id, definition.input, invocation)?.availability
							.kind !== 'enabled'
					) {
						return false;
					}
					reportActionOutcome(
						source,
						() => typedRuntime.execute(definition.id, definition.input, invocation),
						workbenchActionNotAppliedDescriptor(definition.id),
					);
					return true;
				}
				case 'moveActiveContent': {
					// In a Tab row the keys move a whole Tab: the one they stand on, else the Area's shown Tab.
					const row = resolveWorkbenchTabRowFocus(document.activeElement);
					const tabId =
						row === null
							? null
							: (row.tabId ??
								projectWorkspaceRuntime
									.getTerminalContext(row.terminalContextId)
									?.panelWorkspaceStore.getActiveTabId() ??
								null);
					const [actionId, details] =
						row === null || tabId === null
							? [WORKBENCH_SHORTCUTS.moveActiveContent.id, invocation]
							: [
									WORKBENCH_ACTION_IDS.moveActiveTab,
									{ ...invocation, focus: { tabId, terminalContextId: row.terminalContextId } },
								];
					if (
						typedRuntime.resolveAction(actionId, undefined, details)?.availability.kind !==
						'enabled'
					) {
						return false;
					}
					reportActionOutcome(
						source,
						() => typedRuntime.execute(actionId, undefined, details),
						workbenchActionNotAppliedDescriptor(actionId),
					);
					return true;
				}
				case 'closeActiveTerminal':
					return closeShown(source);
				case 'newWorkspace':
				case 'settings':
				case 'shortcuts':
				case 'newTerminalInCurrentDirectory':
				case 'decreaseTerminalFontSize':
				case 'equalizePanels':
				case 'focusActivePanelDown':
				case 'focusActivePanelLeft':
				case 'focusActivePanelNext':
				case 'focusActivePanelPrevious':
				case 'focusActivePanelRight':
				case 'focusActivePanelUp':
				case 'focusActivePanelVisible':
				case 'focusLastPanel':
				case 'focusNextRegion':
				case 'focusPreviousRegion':
				case 'increaseTerminalFontSize':
				case 'maximizeActivePanel':
				case 'moveActivePanelDown':
				case 'moveActivePanelLeft':
				case 'moveActivePanelRight':
				case 'moveActivePanelUp':
				case 'moveActiveTabBackward':
				case 'moveActiveTabForward':
				case 'selectNextChildTerminal':
				case 'selectNextTab':
				case 'selectPreviousChildTerminal':
				case 'toggleChildTerminal':
				case 'selectPreviousTab':
				case 'resetTerminalFontSize':
				case 'resizeActivePanelDown':
				case 'resizeActivePanelLeft':
				case 'resizeActivePanelRight':
				case 'resizeActivePanelUp':
				case 'setTabTitle':
				case 'startAgent':
				case 'splitActivePanelBelow':
				case 'splitActivePanelRight':
				case 'swapActivePanelVisible':
				case 'switchAgentPanelView':
				case 'toggleSidebar': {
					const definition = WORKBENCH_SHORTCUTS[binding.action];
					if (
						typedRuntime.resolveAction(definition.id, undefined, invocation)?.availability.kind !==
						'enabled'
					) {
						return false;
					}
					reportActionOutcome(
						source,
						() => typedRuntime.execute(definition.id, undefined, invocation),
						workbenchActionNotAppliedDescriptor(definition.id),
					);
					return true;
				}
			}
		},
	);

	return {
		closeShown,
		focusAfterTabClose,
		invoke,
		invokeSelfReporting,
		invokeShortcut,
		scope,
		typedRuntime,
	};
}
