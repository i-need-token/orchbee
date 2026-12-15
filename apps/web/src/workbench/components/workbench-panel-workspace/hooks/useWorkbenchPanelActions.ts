import {
	createTypedActionRuntime,
	defineAction,
	type ActionCatalogId,
	type ActionExecution,
	type ActionInputFor,
	type ActionInvocationSource,
	type ActionOutputFor,
	type ActionRuntime,
	type ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { WorkbenchSharedPanelTerminalCreate } from '../../../actions/createSharedPanelTerminal';
import {
	terminalCloseImpact,
	terminalCloseWarningValues,
} from '../../../model/terminal-close-impact';
import type {
	WorkbenchAuthority,
	WorkbenchAuthorityClosure,
} from '../../../types/workbench-authority';
import type { WorkbenchMachineMarks } from '../../../types/workbench-other-machines';
import {
	PANEL_ACTION_IDS,
	panelChildTerminalInput,
	panelCloseInput,
	panelContentInput,
	panelMoveInput,
	panelResizeInput,
	panelSplitInput,
	panelSwapInput,
	panelTargetInput,
	panelVisualSelectionInput,
	type PanelActionCatalog,
	type PanelCloseInput,
	type PanelVisualSelectionInput,
} from '../actions/panel-action-contracts';
import {
	findPanel,
	getDisplayedTerminal,
	panelShownTerminal,
	panelTerminalPresentations,
	type PanelWorkspaceTransition,
	type TabPanelWorkspace,
	type TerminalPresentation,
} from '../model/panel-workspace-state';
import { resolvePanelResize } from '../model/resolvePanelResize';

interface PanelActionOperations {
	readonly activateChildTerminal: (
		panelId: string,
		childPresentationId: TerminalPresentationId,
	) => PanelWorkspaceTransition | null;
	readonly focusPanel: (panelId: string) => PanelWorkspaceTransition | null;
	readonly showContent: (panelId: string, contentId: string) => PanelWorkspaceTransition | null;
	readonly showPrimaryTerminal: (panelId: string) => PanelWorkspaceTransition | null;
	readonly startPanelVisualSelection: (
		panelId: string,
		mode: PanelVisualSelectionInput['mode'],
	) => boolean;
	readonly togglePanelMaximization: (panelId: string) => PanelWorkspaceTransition | null;
}

interface UseWorkbenchPanelActionsOptions {
	readonly activeTab: TabPanelWorkspace | null;
	/** Decides the shared Workbench structure. */
	readonly authority: WorkbenchAuthority;
	readonly createPanelTerminal: WorkbenchSharedPanelTerminalCreate;
	/** Where the Session's terminals run, which a split's directory follows; null without marks. */
	readonly machineMarks: WorkbenchMachineMarks | null;
	readonly operations: PanelActionOperations;
	readonly panelCount: number;
	readonly parentScope: ActionScope;
	readonly runtime: ActionRuntime;
	readonly terminalContextId: string;
}

interface WorkbenchPanelActions {
	readonly execute: <Id extends ActionCatalogId<PanelActionCatalog>>(
		actionId: Id,
		input: ActionInputFor<PanelActionCatalog, Id>,
		source: ActionInvocationSource,
	) => ActionExecution<ActionOutputFor<PanelActionCatalog, Id>>;
	readonly scope: ActionScope;
}

export function useWorkbenchPanelActions({
	activeTab,
	authority,
	createPanelTerminal,
	machineMarks,
	operations,
	panelCount,
	parentScope,
	runtime,
	terminalContextId,
}: UseWorkbenchPanelActionsOptions): WorkbenchPanelActions {
	const scope = React.useMemo(
		() => runtime.createScope('panel-workspace', parentScope),
		[parentScope, runtime],
	);
	const typedRuntime = React.useMemo(
		() => createTypedActionRuntime<PanelActionCatalog>(runtime),
		[runtime],
	);

	React.useEffect(() => {
		const category = {
			id: 'panels',
			title: workbenchMessages.actionCategoryPanels,
		};
		const execution = {
			concurrency: 'parallel' as const,
			concurrencyKey: (input: { readonly panelId: string }) => input.panelId,
			mode: 'foreground' as const,
		};
		const findTarget = (panelId: string) =>
			activeTab === null ? null : findPanel(activeTab.root, panelId);
		const findCloseTarget = (input: PanelCloseInput) =>
			activeTab?.tabId === input.tabId ? findTarget(input.panelId) : null;
		/** As in the TUI, a Panel's Close ends every terminal it holds, whichever one it shows. */
		const closedTerminals = (input: PanelCloseInput): readonly TerminalPresentation[] => {
			const panel = findCloseTarget(input);
			return panel === null ? [] : panelTerminalPresentations(panel);
		};
		const closureFor = (
			input: PanelCloseInput,
			type: 'panel-close' | 'panel-close-if-idle',
		): WorkbenchAuthorityClosure => ({
			panelId: input.panelId,
			tabId: input.tabId,
			terminalContextId,
			type,
		});
		/**
		 * As in the TUI, several Panels close side by side: a close waits only for an earlier close of
		 * its own Panel, so another Panel asks or closes at once while an earlier close is followed.
		 */
		const closeExecution = {
			concurrency: 'serialize' as const,
			concurrencyKey: (input: PanelCloseInput) =>
				`${terminalContextId}:${input.tabId}:${input.panelId}`,
			mode: 'foreground' as const,
		};
		const disabled = { kind: 'disabled' as const };

		// The Server closes a Tab's last Panel together with its Tab.
		const closeAvailability = (input: PanelCloseInput) =>
			findCloseTarget(input) === null ? disabled : { kind: 'enabled' as const };
		/** Whether something in the active Tab stops a layout command. */
		const layoutBlocker = (minimumPanels: number) => {
			const blocked =
				activeTab === null || activeTab.maximizedPanelId !== null || panelCount < minimumPanels;
			return blocked ? disabled : null;
		};
		/** Both Panels must remain, and a Panel never trades places with itself. */
		const pairAvailability = (input: {
			readonly panelId: string;
			readonly targetPanelId: string;
		}) => {
			if (findTarget(input.panelId) === null || findTarget(input.targetPanelId) === null) {
				return disabled;
			}
			return input.panelId === input.targetPanelId ? disabled : { kind: 'enabled' as const };
		};
		/** What a shared change names, because it can settle after this Client has moved elsewhere. */
		const sharedTabTarget =
			activeTab === null ? null : { tabId: activeTab.tabId, terminalContextId };
		/**
		 * A new terminal follows the directory its terminal reported, and otherwise the authority
		 * chooses. A split runs on its Tab's machine, and a directory on another machine names nothing
		 * there, so it never follows a terminal marked with another machine.
		 */
		const reportedDirectory = (panelId: string) => {
			const panel = findTarget(panelId);
			if (panel === null) return undefined;
			const shown = getDisplayedTerminal(panel);
			if (shown === null) return undefined;
			return machineMarks?.shown[shown.presentationId] === undefined
				? (shown.currentCwd ?? undefined)
				: undefined;
		};
		const targetAvailability = (panelId: string) =>
			findTarget(panelId) === null ? disabled : { kind: 'enabled' as const };
		const resultFor = (transition: PanelWorkspaceTransition | null) => {
			if (transition === null || transition.outcome === 'rejected') {
				return {
					code: transition?.rejection ?? 'active-tab-unavailable',
					kind: 'blocked' as const,
				};
			}
			return transition.outcome === 'unchanged'
				? { kind: 'unchanged' as const }
				: { kind: 'completed' as const };
		};
		const registrations = [
			typedRuntime.register(
				scope,
				defineAction({
					category,
					execution,
					getAvailability: (_context, input) => targetAvailability(input.panelId),
					handler: {
						execute: (context, input) => {
							context.markCommitted();
							return resultFor(
								operations.activateChildTerminal(input.panelId, input.childPresentationId),
							);
						},
					},
					id: PANEL_ACTION_IDS.activateChildTerminal,
					input: panelChildTerminalInput,
					title: workbenchMessages.panelActivateChild,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category,
					execution,
					getAvailability: (_context, input) => targetAvailability(input.panelId),
					handler: {
						execute: (context, input) => {
							context.markCommitted();
							return resultFor(operations.showContent(input.panelId, input.contentId));
						},
					},
					id: PANEL_ACTION_IDS.showContent,
					input: panelContentInput,
					title: workbenchMessages.panelContentShow,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category,
					execution,
					getAvailability: (_context, input) =>
						layoutBlocker(3) ?? targetAvailability(input.panelId),
					handler: {
						execute: (_context, input) =>
							operations.startPanelVisualSelection(input.panelId, input.mode)
								? { kind: 'completed' }
								: { code: 'stale-target', kind: 'blocked' },
					},
					id: PANEL_ACTION_IDS.startVisualSelection,
					input: panelVisualSelectionInput,
					title: workbenchMessages.panelVisualSelectionStart,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category,
					execution,
					getAvailability: (_context, input) =>
						layoutBlocker(2) ?? targetAvailability(input.panelId),
					handler: {
						execute: (context) =>
							sharedTabTarget === null
								? { code: 'active-tab-unavailable', kind: 'blocked' }
								: authority.change(context, { ...sharedTabTarget, type: 'panels-equalized' }),
					},
					id: PANEL_ACTION_IDS.equalize,
					input: panelTargetInput,
					title: workbenchMessages.panelEqualize,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category,
					execution,
					getAvailability: (_context, input) => layoutBlocker(2) ?? pairAvailability(input),
					handler: {
						execute: (context, input) => {
							if (sharedTabTarget === null)
								return { code: 'active-tab-unavailable', kind: 'blocked' };
							// Which Panel holds this Client's focus is not the authority's to say.
							operations.focusPanel(input.panelId);
							return authority.change(context, {
								...sharedTabTarget,
								panelId: input.panelId,
								targetPanelId: input.targetPanelId,
								type: 'panels-swapped',
							});
						},
					},
					id: PANEL_ACTION_IDS.swap,
					input: panelSwapInput,
					title: workbenchMessages.panelMove,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category,
					execution,
					getAvailability: (_context, input) =>
						layoutBlocker(1) ?? targetAvailability(input.panelId),
					handler: {
						execute: (context, input) => {
							if (sharedTabTarget === null || activeTab === null) {
								return { code: 'active-tab-unavailable', kind: 'blocked' };
							}
							// A divider already at its limit settles here, so a held chord stops asking.
							const resize = resolvePanelResize(
								activeTab.root,
								input.panelId,
								input.adjustment,
								authority.minimumSplitPercent,
							);
							return resize.kind === 'applied'
								? authority.change(context, {
										...sharedTabTarget,
										adjustment: input.adjustment,
										panelId: input.panelId,
										type: 'panel-size-adjusted',
									})
								: { kind: 'unchanged' };
						},
					},
					id: PANEL_ACTION_IDS.resize,
					input: panelResizeInput,
					title: workbenchMessages.panelResize,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category,
					execution: closeExecution,
					getAvailability: (_context, input) => closeAvailability(input),
					// A Panel that runs nothing closes without asking, and only the authority can tell.
					handler: {
						execute: async (context, input) => {
							const result = await authority.close(
								context,
								closureFor(input, 'panel-close-if-idle'),
							);
							if (result.kind !== 'blocked' || result.code !== 'confirmation-required') {
								return result;
							}
							// The question is its own Action, because this one has already asked the authority.
							typedRuntime.execute(PANEL_ACTION_IDS.closeConfirmed, input, {
								scope,
								source: context.source,
								target: { id: input.panelId, type: 'panel' },
							});
							return { kind: 'unchanged' };
						},
					},
					id: PANEL_ACTION_IDS.close,
					input: panelCloseInput,
					title: workbenchMessages.panelClose,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category,
					confirmation: (input) => ({
						cancelLabel: workbenchMessages.panelCancel,
						confirmLabel: workbenchMessages.panelClose,
						defaultAnswer: 'confirm',
						description: {
							...workbenchMessages.terminalCloseWarning,
							values: terminalCloseWarningValues(
								terminalCloseImpact(closedTerminals(input), authority.terminalStopped),
							),
						},
						risk: 'destructive',
						title: workbenchMessages.panelCloseTitle,
						watch: (withdraw) => authority.watchClose(closureFor(input, 'panel-close'), withdraw),
					}),
					execution: closeExecution,
					getAvailability: (_context, input) => closeAvailability(input),
					handler: {
						execute: (context, input) => authority.close(context, closureFor(input, 'panel-close')),
					},
					id: PANEL_ACTION_IDS.closeConfirmed,
					input: panelCloseInput,
					title: workbenchMessages.panelClose,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category,
					execution,
					getAvailability: (_context, input) => targetAvailability(input.panelId),
					handler: {
						execute: (context, input) => {
							context.markCommitted();
							return resultFor(operations.focusPanel(input.panelId));
						},
					},
					id: PANEL_ACTION_IDS.focus,
					input: panelTargetInput,
					title: workbenchMessages.panelFocus,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category,
					execution,
					getAvailability: (_context, input) =>
						panelCount < 2 ? disabled : pairAvailability(input),
					handler: {
						execute: (context, input) => {
							if (sharedTabTarget === null)
								return { code: 'active-tab-unavailable', kind: 'blocked' };
							// Which Panel holds this Client's focus is not the authority's to say.
							operations.focusPanel(input.panelId);
							return authority.change(context, {
								...sharedTabTarget,
								direction: input.direction,
								panelId: input.panelId,
								targetPanelId: input.targetPanelId,
								type: 'panel-moved',
							});
						},
					},
					id: PANEL_ACTION_IDS.move,
					input: panelMoveInput,
					title: workbenchMessages.panelMove,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category,
					execution,
					getAvailability: (_context, input) => {
						const panel = findTarget(input.panelId);
						if (panel === null) return disabled;
						return (panelShownTerminal(panel)?.activeChildPresentationId ?? null) === null
							? disabled
							: { kind: 'enabled' };
					},
					handler: {
						execute: (context, input) => {
							context.markCommitted();
							return resultFor(operations.showPrimaryTerminal(input.panelId));
						},
					},
					id: PANEL_ACTION_IDS.showPrimaryTerminal,
					input: panelTargetInput,
					title: workbenchMessages.panelShowMainTerminal,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category,
					execution,
					getAvailability: (_context, input) => targetAvailability(input.panelId),
					handler: {
						execute: (context, input) =>
							sharedTabTarget === null
								? { code: 'active-tab-unavailable', kind: 'blocked' }
								: createPanelTerminal(context, {
										...sharedTabTarget,
										...(input.agentStart === undefined ? {} : { agentStart: input.agentStart }),
										cwd: reportedDirectory(input.panelId),
										direction: input.direction,
										panelId: input.panelId,
									}),
					},
					id: PANEL_ACTION_IDS.split,
					input: panelSplitInput,
					title: workbenchMessages.panelSplit,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category,
					execution,
					getAvailability: (_context, input) =>
						panelCount < 2 ? disabled : targetAvailability(input.panelId),
					handler: {
						execute: (context, input) => {
							context.markCommitted();
							return resultFor(operations.togglePanelMaximization(input.panelId));
						},
					},
					id: PANEL_ACTION_IDS.toggleMaximization,
					input: panelTargetInput,
					title: workbenchMessages.panelMaximize,
				}),
			),
		];

		return () => {
			for (const registration of registrations) {
				registration.dispose();
			}
		};
	}, [
		activeTab,
		authority,
		createPanelTerminal,
		machineMarks,
		operations,
		panelCount,
		scope,
		terminalContextId,
		typedRuntime,
	]);

	const execute = useMemoizedFn(
		<Id extends ActionCatalogId<PanelActionCatalog>>(
			actionId: Id,
			input: ActionInputFor<PanelActionCatalog, Id>,
			source: ActionInvocationSource,
		): ActionExecution<ActionOutputFor<PanelActionCatalog, Id>> => {
			const panelId =
				typeof input === 'object' &&
				input !== null &&
				'panelId' in input &&
				typeof input.panelId === 'string'
					? input.panelId
					: null;
			return typedRuntime.execute(actionId, input, {
				scope,
				source,
				...(panelId === null ? {} : { target: { id: panelId, type: 'panel' } }),
			});
		},
	);

	return { execute, scope };
}
