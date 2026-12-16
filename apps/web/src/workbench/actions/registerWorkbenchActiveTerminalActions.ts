import {
	defineAction,
	noActionInput,
	type ActionAvailabilityContext,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionMessageDescriptor,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
	type PreparedActionInvocation,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { workbenchMessages } from '@orchbee/i18n';
import type { WorkbenchAgentStartProvider } from '@orchbee/workbench-client-protocol';

import { PANEL_ACTION_IDS } from '../components/workbench-panel-workspace/actions/panel-action-contracts';
import {
	resolvePanelFocusByPosition,
	type PanelFocusByPositionResolution,
} from '../components/workbench-panel-workspace/model/resolvePanelFocusByPosition';
import {
	resolveActiveTerminalCommand,
	type ActiveTerminalCommand,
	type ActiveTerminalCommandResolution,
} from '../model/resolveActiveTerminalCommand';
import { dockedAreaBeside, readWorkbenchDockedLayout } from '../model/workbench-docked-layout';
import type { WorkbenchHiddenDockedAreas } from '../model/WorkbenchHiddenDockedAreas';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import { executePreparedDescendantAction } from './executePreparedDescendantAction';
import { WORKBENCH_DESCENDANT_ACTION_DISCOVERY_INPUTS } from './workbench-descendant-action-discovery';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchActionCatalog,
	type WorkbenchAgentStartOption,
	type WorkbenchPanelPositionInput,
	workbenchAgentStartOption,
	workbenchPanelPositionInput,
} from './workbench-action-ids';

interface RegisterWorkbenchActiveTerminalActionsOptions {
	/** Whether the authority closes one content of a Panel, as the Close of a Panel of several needs. */
	readonly closesContents?: boolean | undefined;
	/**
	 * The docked Areas this window keeps out of view, where it lays Areas out side by side: a Panel
	 * focus key at its Tab's edge then crosses into the Area beside in view. Without it the keys stay.
	 */
	readonly hiddenDockedAreas?: WorkbenchHiddenDockedAreas | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly runtime: ActionRuntime;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

export function registerWorkbenchActiveTerminalActions({
	closesContents = false,
	hiddenDockedAreas,
	projectWorkspaceRuntime,
	runtime,
	scope,
	typedRuntime,
}: RegisterWorkbenchActiveTerminalActionsOptions): readonly ActionDisposable[] {
	const terminalCategory = {
		id: 'terminal',
		title: workbenchMessages.actionCategoryTerminal,
	};
	const panelCategory = {
		id: 'panels',
		title: workbenchMessages.actionCategoryPanels,
	};
	const availabilityFor =
		(command: ActiveTerminalCommand) => (context: ActionAvailabilityContext) => {
			const resolution = resolveForContext(
				projectWorkspaceRuntime,
				command,
				context,
				closesContents,
			);
			return resolution.kind === 'ready'
				? ({ kind: 'enabled' } as const)
				: ({ kind: 'disabled' } as const);
		};
	const execute = (command: ActiveTerminalCommand) => async (context: ActionExecutionContext) =>
		await executeResolvedCommand({
			closesContents,
			command,
			context,
			projectWorkspaceRuntime,
			runtime,
			scope,
		});
	/**
	 * The docked Area of Tabs a Panel focus key crosses into from its Tab's edge: the one beside the
	 * keys' docked Area on that side of the layout as this window shows it, and from a maximized Area
	 * as it shows without, which taking the keys restores; null for none, as from a floating window or
	 * a folded Area shown over the layout.
	 */
	const areaBeside = (resolution: ActiveTerminalCommandResolution): string | null => {
		if (
			hiddenDockedAreas === undefined ||
			resolution.kind !== 'unavailable' ||
			resolution.reason !== 'directional-neighbor-unavailable'
		) {
			return null;
		}
		const { activeLocation, workspaces } = projectWorkspaceRuntime.getSnapshot();
		const workspace =
			activeLocation.kind === 'workspace'
				? workspaces.find(({ id }) => id === activeLocation.workspaceId)
				: undefined;
		const from = projectWorkspaceRuntime.getFocusedTerminalContext();
		if (workspace === undefined || from === null) return null;
		// Behind a maximized Area the others keep their places in the layout.
		const unplaced = new Set(
			hiddenDockedAreas.maximized() === null ? hiddenDockedAreas.getSnapshot() : [],
		);
		const over = hiddenDockedAreas.over();
		if (over !== null) unplaced.add(over);
		return dockedAreaBeside(
			readWorkbenchDockedLayout(workspace),
			unplaced,
			from.terminalContextId,
			resolution.direction,
		);
	};
	/** Moves the keys to the Panel on that side, or at the Tab's edge into the Area beside. */
	const focusToward = (command: 'focus-down' | 'focus-left' | 'focus-right' | 'focus-up') => ({
		getAvailability: (context: ActionAvailabilityContext) => {
			const resolution = resolveForContext(
				projectWorkspaceRuntime,
				command,
				context,
				closesContents,
			);
			return resolution.kind === 'ready' || areaBeside(resolution) !== null
				? ({ kind: 'enabled' } as const)
				: ({ kind: 'disabled' } as const);
		},
		handler: {
			execute: async (context: ActionExecutionContext): Promise<ActionResult<void>> => {
				const beside = areaBeside(
					resolveForContext(projectWorkspaceRuntime, command, context, closesContents),
				);
				if (beside === null) return await execute(command)(context);
				// Its focused Panel's terminal or file then takes the keys, as a Panel focused in a Tab does.
				projectWorkspaceRuntime.focusArea(beside);
				return { kind: 'completed' };
			},
		},
	});
	/** A split can name the Agent its new terminal runs first, as Start Agent asks. */
	const executeSplit =
		(command: ActiveTerminalCommand) =>
		async (context: ActionExecutionContext, input: WorkbenchAgentStartOption) =>
			await executeResolvedCommand({
				agentStart: input?.agentStart,
				closesContents,
				command,
				context,
				projectWorkspaceRuntime,
				runtime,
				scope,
			});

	return [
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-focus-by-position',
					mode: 'foreground',
				},
				getAvailability: (context, input) => {
					const prepared = preparePanelPositionFocus({
						context,
						input,
						projectWorkspaceRuntime,
						runtime,
						scope,
					});
					switch (prepared.kind) {
						case 'ready':
							return { kind: 'enabled' };
						case 'unavailable':
							return { kind: 'disabled' };
						case 'lower-disabled':
							return { kind: 'disabled', reason: prepared.reason };
						case 'hidden':
							return prepared;
					}
				},
				handler: {
					execute: async (context, input) => {
						const prepared = preparePanelPositionFocus({
							context,
							input,
							projectWorkspaceRuntime,
							runtime,
							scope,
						});
						if (prepared.kind === 'ready') {
							return await executePreparedDescendantAction(context, runtime, prepared.invocation);
						}
						return prepared.kind === 'unavailable'
							? { code: prepared.reason, kind: 'blocked' }
							: { code: 'active-command-target-unavailable', kind: 'blocked' };
					},
				},
				id: WORKBENCH_ACTION_IDS.focusActivePanelByPosition,
				input: workbenchPanelPositionInput,
				title: workbenchMessages.panelFocusByPosition,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: terminalCategory,
				// The lower close serializes on its own Panel or Tab, so the Close key closes another
				// Panel at once while an earlier close is followed, as in the TUI.
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-terminal-close',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('close'),
				handler: { execute: execute('close') },
				id: WORKBENCH_ACTION_IDS.closeActiveTerminal,
				input: noActionInput,
				title: workbenchMessages.terminalCloseActive,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-focus-visible',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('focus-visible'),
				handler: { execute: execute('focus-visible') },
				id: WORKBENCH_ACTION_IDS.focusActivePanelVisible,
				input: noActionInput,
				title: workbenchMessages.panelFocusVisible,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-focus-next',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('focus-next'),
				handler: { execute: execute('focus-next') },
				id: WORKBENCH_ACTION_IDS.focusActivePanelNext,
				input: noActionInput,
				title: workbenchMessages.panelFocusNext,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-swap-visible',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('swap-visible'),
				handler: { execute: execute('swap-visible') },
				id: WORKBENCH_ACTION_IDS.swapActivePanelVisible,
				input: noActionInput,
				title: workbenchMessages.panelSwapVisible,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-focus-previous',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('focus-previous'),
				handler: { execute: execute('focus-previous') },
				id: WORKBENCH_ACTION_IDS.focusActivePanelPrevious,
				input: noActionInput,
				title: workbenchMessages.panelFocusPrevious,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-child-terminal-next',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('child-terminal-next'),
				handler: { execute: execute('child-terminal-next') },
				id: WORKBENCH_ACTION_IDS.selectNextChildTerminal,
				input: noActionInput,
				title: workbenchMessages.panelChildTerminalSelectNext,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-child-terminal-previous',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('child-terminal-previous'),
				handler: { execute: execute('child-terminal-previous') },
				id: WORKBENCH_ACTION_IDS.selectPreviousChildTerminal,
				input: noActionInput,
				title: workbenchMessages.panelChildTerminalSelectPrevious,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-content-next',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('content-next'),
				handler: { execute: execute('content-next') },
				id: WORKBENCH_ACTION_IDS.selectNextContent,
				input: noActionInput,
				title: workbenchMessages.panelContentSelectNext,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-content-previous',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('content-previous'),
				handler: { execute: execute('content-previous') },
				id: WORKBENCH_ACTION_IDS.selectPreviousContent,
				input: noActionInput,
				title: workbenchMessages.panelContentSelectPrevious,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-equalize',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('equalize'),
				handler: { execute: execute('equalize') },
				id: WORKBENCH_ACTION_IDS.equalizeActivePanels,
				input: noActionInput,
				title: workbenchMessages.panelEqualize,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-move-down',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('move-down'),
				handler: { execute: execute('move-down') },
				id: WORKBENCH_ACTION_IDS.moveActivePanelDown,
				input: noActionInput,
				title: workbenchMessages.panelMoveDown,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-move-left',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('move-left'),
				handler: { execute: execute('move-left') },
				id: WORKBENCH_ACTION_IDS.moveActivePanelLeft,
				input: noActionInput,
				title: workbenchMessages.panelMoveLeft,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-move-right',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('move-right'),
				handler: { execute: execute('move-right') },
				id: WORKBENCH_ACTION_IDS.moveActivePanelRight,
				input: noActionInput,
				title: workbenchMessages.panelMoveRight,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-move-up',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('move-up'),
				handler: { execute: execute('move-up') },
				id: WORKBENCH_ACTION_IDS.moveActivePanelUp,
				input: noActionInput,
				title: workbenchMessages.panelMoveUp,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-resize',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('resize-down'),
				handler: { execute: execute('resize-down') },
				id: WORKBENCH_ACTION_IDS.resizeActivePanelDown,
				input: noActionInput,
				title: workbenchMessages.panelResizeDown,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-resize',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('resize-left'),
				handler: { execute: execute('resize-left') },
				id: WORKBENCH_ACTION_IDS.resizeActivePanelLeft,
				input: noActionInput,
				title: workbenchMessages.panelResizeLeft,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-resize',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('resize-right'),
				handler: { execute: execute('resize-right') },
				id: WORKBENCH_ACTION_IDS.resizeActivePanelRight,
				input: noActionInput,
				title: workbenchMessages.panelResizeRight,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-resize',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('resize-up'),
				handler: { execute: execute('resize-up') },
				id: WORKBENCH_ACTION_IDS.resizeActivePanelUp,
				input: noActionInput,
				title: workbenchMessages.panelResizeUp,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-focus-down',
					mode: 'foreground',
				},
				...focusToward('focus-down'),
				id: WORKBENCH_ACTION_IDS.focusActivePanelDown,
				input: noActionInput,
				title: workbenchMessages.panelFocusDown,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-focus-left',
					mode: 'foreground',
				},
				...focusToward('focus-left'),
				id: WORKBENCH_ACTION_IDS.focusActivePanelLeft,
				input: noActionInput,
				title: workbenchMessages.panelFocusLeft,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-focus-right',
					mode: 'foreground',
				},
				...focusToward('focus-right'),
				id: WORKBENCH_ACTION_IDS.focusActivePanelRight,
				input: noActionInput,
				title: workbenchMessages.panelFocusRight,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-focus-up',
					mode: 'foreground',
				},
				...focusToward('focus-up'),
				id: WORKBENCH_ACTION_IDS.focusActivePanelUp,
				input: noActionInput,
				title: workbenchMessages.panelFocusUp,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-maximization',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('toggle-maximization'),
				handler: { execute: execute('toggle-maximization') },
				id: WORKBENCH_ACTION_IDS.toggleActivePanelMaximization,
				input: noActionInput,
				title: workbenchMessages.panelToggleMaximization,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-split-below',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('split-below'),
				handler: { execute: executeSplit('split-below') },
				id: WORKBENCH_ACTION_IDS.splitActivePanelBelow,
				input: workbenchAgentStartOption,
				title: workbenchMessages.panelSplitBelow,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-split-right',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('split-right'),
				handler: { execute: executeSplit('split-right') },
				id: WORKBENCH_ACTION_IDS.splitActivePanelRight,
				input: workbenchAgentStartOption,
				title: workbenchMessages.panelSplitRight,
			}),
		),
		// Search holds the directions the panel menu leaves out, as the TUI's global menu does.
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-split-above',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('split-above'),
				handler: { execute: execute('split-above') },
				id: WORKBENCH_ACTION_IDS.splitActivePanelAbove,
				input: noActionInput,
				title: workbenchMessages.panelSplitAbove,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: panelCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-panel-split-left',
					mode: 'foreground',
				},
				getAvailability: availabilityFor('split-left'),
				handler: { execute: execute('split-left') },
				id: WORKBENCH_ACTION_IDS.splitActivePanelLeft,
				input: noActionInput,
				title: workbenchMessages.panelSplitLeft,
			}),
		),
	];
}

/**
 * A position that names no Panel is unavailable; otherwise the Panel's own focus Action decides,
 * lending its reason when it refuses with one, and no Panel surface offering it hides the Action.
 */
type PreparedPanelPositionFocus =
	| {
			readonly invocation: PreparedActionInvocation;
			readonly kind: 'ready';
	  }
	| {
			readonly kind: 'unavailable';
			readonly reason:
				| Extract<PanelFocusByPositionResolution, { kind: 'unavailable' }>['reason']
				| 'active-tab-unavailable'
				| 'panel-unavailable';
	  }
	| { readonly kind: 'lower-disabled'; readonly reason?: ActionMessageDescriptor | undefined }
	| { readonly kind: 'hidden' };

function preparePanelPositionFocus({
	context,
	input,
	projectWorkspaceRuntime,
	runtime,
	scope,
}: {
	readonly context: ActionAvailabilityContext | ActionExecutionContext;
	readonly input: WorkbenchPanelPositionInput;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly runtime: ActionRuntime;
	readonly scope: ActionScope;
}): PreparedPanelPositionFocus {
	const resolution = resolvePanelPositionForContext(projectWorkspaceRuntime, input, context);
	if (resolution.kind === 'unavailable') return resolution;

	const actionId = PANEL_ACTION_IDS.focus;
	const inputByActionId = { [actionId]: { panelId: resolution.panelId } };
	const candidates = runtime
		.discover(
			{
				scope,
				source: context.source,
				target: { id: resolution.panelId, type: 'panel' },
			},
			{
				includeDescendants: true,
				inputByActionId: {
					...WORKBENCH_DESCENDANT_ACTION_DISCOVERY_INPUTS,
					...inputByActionId,
				},
			},
		)
		.filter((result) => result.kind === 'ready' && result.descriptor.id === actionId);
	const enabled = candidates.find((result) => result.availability.kind === 'enabled');
	if (enabled?.kind === 'ready') return { invocation: enabled.invocation, kind: 'ready' };
	for (const { availability } of candidates) {
		if (availability.kind === 'disabled') {
			return { kind: 'lower-disabled', reason: availability.reason };
		}
	}
	return { kind: 'hidden' };
}

function resolvePanelPositionForContext(
	projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime,
	input: WorkbenchPanelPositionInput,
	context: ActionAvailabilityContext | ActionExecutionContext,
):
	| PanelFocusByPositionResolution
	| {
			readonly kind: 'unavailable';
			readonly reason: 'active-tab-unavailable' | 'panel-unavailable';
	  } {
	if (context.target !== undefined && context.target.type !== 'panel') {
		return { kind: 'unavailable', reason: 'panel-unavailable' };
	}
	const terminalContext = projectWorkspaceRuntime.getFocusedTerminalContext();
	const activeTabId = terminalContext?.panelWorkspaceStore.getActiveTabId() ?? null;
	if (terminalContext === null || activeTabId === null) {
		return { kind: 'unavailable', reason: 'active-tab-unavailable' };
	}
	const activeTab = terminalContext.panelWorkspaceStore
		.getSnapshot()
		.tabs.find((tab) => tab.tabId === activeTabId);
	if (activeTab === undefined) {
		return { kind: 'unavailable', reason: 'active-tab-unavailable' };
	}
	return resolvePanelFocusByPosition({
		maximizedPanelId: activeTab.maximizedPanelId,
		position: input.position,
		root: activeTab.root,
		sourcePanelId: context.target?.id ?? activeTab.focusedPanelId,
	});
}

function resolveForContext(
	projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime,
	command: ActiveTerminalCommand,
	context: ActionAvailabilityContext,
	closesContents: boolean,
): ActiveTerminalCommandResolution {
	if (context.target !== undefined && context.target.type !== 'panel') {
		return { kind: 'unavailable', reason: 'panel-unavailable' };
	}
	const terminalContext = projectWorkspaceRuntime.getFocusedTerminalContext();
	if (terminalContext === null) return { kind: 'unavailable', reason: 'active-tab-unavailable' };
	return resolveActiveTerminalCommand({
		activeTabId: terminalContext.panelWorkspaceStore.getActiveTabId(),
		closesContents,
		command,
		state: terminalContext.panelWorkspaceStore.getSnapshot(),
		targetPanelId: context.target?.id ?? null,
		terminalContextId: terminalContext.terminalContextId,
	});
}

async function executeResolvedCommand({
	agentStart,
	closesContents,
	command,
	context,
	projectWorkspaceRuntime,
	runtime,
	scope,
}: {
	/** The Agent a split's new terminal runs first. */
	readonly agentStart?: WorkbenchAgentStartProvider | undefined;
	readonly closesContents: boolean;
	readonly command: ActiveTerminalCommand;
	readonly context: ActionExecutionContext;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly runtime: ActionRuntime;
	readonly scope: ActionScope;
}): Promise<ActionResult<void>> {
	const resolution = resolveForContext(projectWorkspaceRuntime, command, context, closesContents);
	if (resolution.kind === 'unavailable') {
		return { code: resolution.reason, kind: 'blocked' };
	}
	const prepared = runtime
		.discover(
			{
				scope,
				source: context.source,
				target: { id: resolution.panelId, type: 'panel' },
			},
			{
				includeDescendants: true,
				inputByActionId: {
					...WORKBENCH_DESCENDANT_ACTION_DISCOVERY_INPUTS,
					[resolution.actionId]:
						resolution.actionId === PANEL_ACTION_IDS.split && agentStart !== undefined
							? { ...resolution.input, agentStart }
							: resolution.input,
				},
			},
		)
		.find(
			(result) =>
				result.kind === 'ready' &&
				result.descriptor.id === resolution.actionId &&
				result.availability.kind === 'enabled',
		);
	if (prepared?.kind !== 'ready') {
		return { code: 'active-command-target-unavailable', kind: 'blocked' };
	}

	return await executePreparedDescendantAction(context, runtime, prepared.invocation);
}
