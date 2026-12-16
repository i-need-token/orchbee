import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchChildTerminalTargetInput,
	type WorkbenchContentTargetInput,
} from '../actions/workbench-action-ids';
import {
	CHILD_TERMINAL_DRAWER_ACTION_IDS,
	PANEL_ACTION_IDS,
	type PanelChildTerminalDrawerEdgeInput,
	type PanelChildTerminalInput,
	type PanelCloseInput,
	type PanelContentInput,
	type PanelResizeInput,
	type PanelSplitInput,
	type PanelSwapInput,
	type PanelTargetInput,
	type PanelVisualSelectionInput,
} from '../components/workbench-panel-workspace/actions/panel-action-contracts';
import {
	collectPanelLeaves,
	findPanel,
	panelContentId,
	panelShownTerminal,
	type PanelSplitDirection,
	type PanelWorkspaceState,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import {
	resolveDirectionalPanelFocus,
	type PanelFocusDirection,
} from '../components/workbench-panel-workspace/model/resolveDirectionalPanelFocus';
import {
	resolveCyclicPanelFocus,
	type PanelFocusCycleDirection,
} from '../components/workbench-panel-workspace/model/resolveCyclicPanelFocus';
import {
	panelResizeAdjustmentToward,
	type PanelResizeDirection,
} from '../components/workbench-panel-workspace/model/panelResizeAdjustmentToward';
import {
	startPanelVisualSelection,
	type PanelVisualSelectionMode,
	type PanelVisualSelectionStartResult,
} from '../components/workbench-panel-workspace/model/panel-visual-selection';

export type ActiveTerminalCommand =
	| 'child-terminal-next'
	| 'child-terminal-previous'
	| 'close'
	| 'content-next'
	| 'content-previous'
	| 'equalize'
	| 'focus-down'
	| 'focus-left'
	| 'focus-next'
	| 'focus-previous'
	| 'focus-right'
	| 'focus-up'
	| 'focus-visible'
	| 'move-down'
	| 'move-left'
	| 'move-right'
	| 'move-up'
	| 'resize-down'
	| 'resize-left'
	| 'resize-right'
	| 'resize-up'
	| 'split-above'
	| 'split-below'
	| 'split-left'
	| 'split-right'
	| 'swap-visible'
	| 'toggle-maximization';

const PANEL_SPLIT_DIRECTION_BY_COMMAND = {
	'split-above': 'above',
	'split-below': 'below',
	'split-left': 'left',
	'split-right': 'right',
} as const satisfies Readonly<
	Record<'split-above' | 'split-below' | 'split-left' | 'split-right', PanelSplitDirection>
>;

const PANEL_FOCUS_DIRECTION_BY_COMMAND = {
	'focus-down': 'down',
	'focus-left': 'left',
	'focus-right': 'right',
	'focus-up': 'up',
} as const satisfies Readonly<
	Record<'focus-down' | 'focus-left' | 'focus-right' | 'focus-up', PanelFocusDirection>
>;

const PANEL_MOVE_DIRECTION_BY_COMMAND = {
	'move-down': 'down',
	'move-left': 'left',
	'move-right': 'right',
	'move-up': 'up',
} as const satisfies Readonly<
	Record<Extract<ActiveTerminalCommand, `move-${string}`>, PanelFocusDirection>
>;

const PANEL_RESIZE_DIRECTION_BY_COMMAND = {
	'resize-down': 'down',
	'resize-left': 'left',
	'resize-right': 'right',
	'resize-up': 'up',
} as const satisfies Readonly<
	Record<Extract<ActiveTerminalCommand, `resize-${string}`>, PanelResizeDirection>
>;

const PANEL_FOCUS_CYCLE_DIRECTION_BY_COMMAND = {
	'focus-next': 'next',
	'focus-previous': 'previous',
} as const satisfies Readonly<Record<'focus-next' | 'focus-previous', PanelFocusCycleDirection>>;

const PANEL_VISUAL_SELECTION_UNAVAILABLE_REASON_BY_REASON = {
	'invalid-panel-order': 'panel-unavailable',
	'panel-maximized': 'panel-maximized',
	'requires-multiple-panels': 'requires-multiple-panels',
	'source-panel-unavailable': 'panel-unavailable',
} as const satisfies Readonly<
	Record<
		Extract<PanelVisualSelectionStartResult, { kind: 'unavailable' }>['reason'],
		'panel-maximized' | 'panel-unavailable' | 'requires-multiple-panels'
	>
>;

interface ResolveActiveTerminalCommandOptions {
	readonly activeTabId: string | null;
	/** Whether the authority closes one content of a Panel, as the Close of a Panel of several needs. */
	readonly closesContents?: boolean | undefined;
	readonly command: ActiveTerminalCommand;
	readonly state: PanelWorkspaceState;
	readonly targetPanelId: string | null;
	/** The terminal context `state` belongs to, which a child terminal's close names. */
	readonly terminalContextId: string;
}

export type ActiveTerminalCommandResolution =
	| {
			readonly actionId: typeof PANEL_ACTION_IDS.activateChildTerminal;
			readonly input: PanelChildTerminalInput;
			readonly kind: 'ready';
			readonly panelId: string;
	  }
	| {
			readonly actionId: typeof PANEL_ACTION_IDS.showContent;
			readonly input: PanelContentInput;
			readonly kind: 'ready';
			readonly panelId: string;
	  }
	| {
			readonly actionId: typeof WORKBENCH_ACTION_IDS.closeContentTarget;
			readonly input: WorkbenchContentTargetInput;
			readonly kind: 'ready';
			readonly panelId: string;
	  }
	| {
			readonly actionId: typeof PANEL_ACTION_IDS.showPrimaryTerminal;
			readonly input: PanelTargetInput;
			readonly kind: 'ready';
			readonly panelId: string;
	  }
	| {
			readonly actionId: typeof PANEL_ACTION_IDS.equalize;
			readonly input: PanelTargetInput;
			readonly kind: 'ready';
			readonly panelId: string;
	  }
	| {
			readonly actionId: typeof PANEL_ACTION_IDS.focus;
			readonly input: PanelTargetInput;
			readonly kind: 'ready';
			readonly panelId: string;
	  }
	| {
			readonly actionId: typeof PANEL_ACTION_IDS.close;
			readonly input: PanelCloseInput;
			readonly kind: 'ready';
			readonly panelId: string;
	  }
	| {
			readonly actionId: typeof WORKBENCH_ACTION_IDS.closeChildTerminalTarget;
			readonly input: WorkbenchChildTerminalTargetInput;
			readonly kind: 'ready';
			readonly panelId: string;
	  }
	| {
			readonly actionId: typeof PANEL_ACTION_IDS.split;
			readonly input: PanelSplitInput;
			readonly kind: 'ready';
			readonly panelId: string;
	  }
	| {
			readonly actionId: typeof PANEL_ACTION_IDS.resize;
			readonly input: PanelResizeInput;
			readonly kind: 'ready';
			readonly panelId: string;
	  }
	| {
			readonly actionId: typeof CHILD_TERMINAL_DRAWER_ACTION_IDS.moveEdge;
			readonly input: PanelChildTerminalDrawerEdgeInput;
			readonly kind: 'ready';
			readonly panelId: string;
	  }
	| {
			readonly actionId: typeof PANEL_ACTION_IDS.startVisualSelection;
			readonly input: PanelVisualSelectionInput;
			readonly kind: 'ready';
			readonly panelId: string;
	  }
	| {
			readonly actionId: typeof PANEL_ACTION_IDS.swap;
			readonly input: PanelSwapInput;
			readonly kind: 'ready';
			readonly panelId: string;
	  }
	| {
			readonly actionId: typeof PANEL_ACTION_IDS.toggleMaximization;
			readonly input: PanelTargetInput;
			readonly kind: 'ready';
			readonly panelId: string;
	  }
	| {
			/** Names the side without a Panel, so the reason can say which. */
			readonly direction: PanelFocusDirection;
			readonly kind: 'unavailable';
			readonly reason: 'directional-neighbor-unavailable';
	  }
	| {
			readonly kind: 'unavailable';
			readonly reason:
				| 'active-tab-unavailable'
				| 'divider-unavailable'
				| 'panel-maximized'
				| 'panel-unavailable'
				| 'requires-child-terminals'
				| 'requires-multiple-panels'
				| 'requires-panel-contents';
	  };

export function resolveActiveTerminalCommand({
	activeTabId,
	closesContents = false,
	command,
	state,
	targetPanelId,
	terminalContextId,
}: ResolveActiveTerminalCommandOptions): ActiveTerminalCommandResolution {
	if (activeTabId === null) {
		return { kind: 'unavailable', reason: 'active-tab-unavailable' };
	}
	const activeTab = state.tabs.find((tab) => tab.tabId === activeTabId);
	if (activeTab === undefined) {
		return { kind: 'unavailable', reason: 'active-tab-unavailable' };
	}
	const panelId = targetPanelId ?? activeTab.focusedPanelId;
	const panel = findPanel(activeTab.root, panelId);
	if (panel === null) {
		return { kind: 'unavailable', reason: 'panel-unavailable' };
	}

	switch (command) {
		// The main terminal, with the drawer collapsed, then each child terminal in the bottom bar's
		// order, wrapping at both ends.
		case 'child-terminal-next':
		case 'child-terminal-previous': {
			const content = panelShownTerminal(panel);
			const terminals = [
				null,
				...(content?.childPresentations ?? []).map((child) => child.presentationId),
			];
			if (content === null || terminals.length < 2) {
				return { kind: 'unavailable', reason: 'requires-child-terminals' };
			}
			const shown = Math.max(0, terminals.indexOf(content.activeChildPresentationId));
			const step = command === 'child-terminal-next' ? 1 : terminals.length - 1;
			const childPresentationId = terminals[(shown + step) % terminals.length] ?? null;
			return childPresentationId === null
				? {
						actionId: PANEL_ACTION_IDS.showPrimaryTerminal,
						input: { panelId },
						kind: 'ready',
						panelId,
					}
				: {
						actionId: PANEL_ACTION_IDS.activateChildTerminal,
						input: { childPresentationId, panelId },
						kind: 'ready',
						panelId,
					};
		}
		// Each content of the Panel in its title bar's order, wrapping at both ends.
		case 'content-next':
		case 'content-previous': {
			const { contents } = panel;
			if (contents.length < 2) {
				return { kind: 'unavailable', reason: 'requires-panel-contents' };
			}
			const shown = Math.max(
				0,
				contents.findIndex((content) => panelContentId(content) === panel.shownContentId),
			);
			const step = command === 'content-next' ? 1 : contents.length - 1;
			const next = contents[(shown + step) % contents.length];
			return next === undefined
				? { kind: 'unavailable', reason: 'requires-panel-contents' }
				: {
						actionId: PANEL_ACTION_IDS.showContent,
						input: { contentId: panelContentId(next), panelId },
						kind: 'ready',
						panelId,
					};
		}
		// Close acts on what it is invoked on. A child terminal the drawer shows closes alone, as its
		// bottom bar item's close does; otherwise the content the Panel shows closes. A Panel's only
		// content closes its whole Panel, and the Server closes a last Panel's Tab with it.
		case 'close': {
			const activeChildPresentationId =
				panelShownTerminal(panel)?.activeChildPresentationId ?? null;
			if (activeChildPresentationId !== null) {
				return {
					actionId: WORKBENCH_ACTION_IDS.closeChildTerminalTarget,
					input: {
						panelId,
						presentationId: activeChildPresentationId,
						tabId: activeTabId,
						terminalContextId,
					},
					kind: 'ready',
					panelId,
				};
			}
			if (panel.contents.length === 1) {
				return {
					actionId: PANEL_ACTION_IDS.close,
					input: { panelId, tabId: activeTabId },
					kind: 'ready',
					panelId,
				};
			}
			return closesContents
				? {
						actionId: WORKBENCH_ACTION_IDS.closeContentTarget,
						input: {
							contentId: panel.shownContentId,
							panelId,
							tabId: activeTabId,
							terminalContextId,
						},
						kind: 'ready',
						panelId,
					}
				: { kind: 'unavailable', reason: 'panel-unavailable' };
		}
		case 'split-above':
		case 'split-below':
		case 'split-left':
		case 'split-right':
			return {
				actionId: PANEL_ACTION_IDS.split,
				input: { direction: PANEL_SPLIT_DIRECTION_BY_COMMAND[command], panelId },
				kind: 'ready',
				panelId,
			};
		case 'equalize':
			if (activeTab.maximizedPanelId !== null) {
				return { kind: 'unavailable', reason: 'panel-maximized' };
			}
			return collectPanelLeaves(activeTab.root).length < 2
				? { kind: 'unavailable', reason: 'requires-multiple-panels' }
				: {
						actionId: PANEL_ACTION_IDS.equalize,
						input: { panelId },
						kind: 'ready',
						panelId,
					};
		case 'resize-down':
		case 'resize-left':
		case 'resize-right':
		case 'resize-up': {
			// While the Panel shows a child terminal, Up and Down move its drawer's top edge instead,
			// with one Panel or a maximized one too; Left and Right still move a divider.
			if (
				(command === 'resize-down' || command === 'resize-up') &&
				(panelShownTerminal(panel)?.activeChildPresentationId ?? null) !== null
			) {
				return {
					actionId: CHILD_TERMINAL_DRAWER_ACTION_IDS.moveEdge,
					input: { direction: command === 'resize-up' ? 'up' : 'down', panelId },
					kind: 'ready',
					panelId,
				};
			}
			if (activeTab.maximizedPanelId !== null) {
				return { kind: 'unavailable', reason: 'panel-maximized' };
			}
			// With no divider on that axis the chord stays free; at a size limit it still applies and settles.
			const adjustment = panelResizeAdjustmentToward(
				activeTab.root,
				panelId,
				PANEL_RESIZE_DIRECTION_BY_COMMAND[command],
			);
			return adjustment === null
				? { kind: 'unavailable', reason: 'divider-unavailable' }
				: {
						actionId: PANEL_ACTION_IDS.resize,
						input: { adjustment, panelId },
						kind: 'ready',
						panelId,
					};
		}
		case 'toggle-maximization':
			return collectPanelLeaves(activeTab.root).length < 2
				? { kind: 'unavailable', reason: 'requires-multiple-panels' }
				: {
						actionId: PANEL_ACTION_IDS.toggleMaximization,
						input: { panelId },
						kind: 'ready',
						panelId,
					};
		case 'focus-down':
		case 'focus-left':
		case 'focus-right':
		case 'focus-up': {
			// The Tab's edge is its Panels', zoomed or not, where the keys cross into the Area beside.
			const direction = PANEL_FOCUS_DIRECTION_BY_COMMAND[command];
			const targetId = resolveDirectionalPanelFocus(activeTab.root, panelId, direction);
			if (targetId === null) {
				return { direction, kind: 'unavailable', reason: 'directional-neighbor-unavailable' };
			}
			return activeTab.maximizedPanelId === null
				? {
						actionId: PANEL_ACTION_IDS.focus,
						input: { panelId: targetId },
						kind: 'ready',
						panelId: targetId,
					}
				: { kind: 'unavailable', reason: 'panel-maximized' };
		}
		case 'focus-next':
		case 'focus-previous': {
			if (activeTab.maximizedPanelId !== null) {
				return { kind: 'unavailable', reason: 'panel-maximized' };
			}
			const targetId = resolveCyclicPanelFocus({
				direction: PANEL_FOCUS_CYCLE_DIRECTION_BY_COMMAND[command],
				maximizedPanelId: activeTab.maximizedPanelId,
				root: activeTab.root,
				sourcePanelId: panelId,
			});
			return targetId === null
				? { kind: 'unavailable', reason: 'requires-multiple-panels' }
				: {
						actionId: PANEL_ACTION_IDS.focus,
						input: { panelId: targetId },
						kind: 'ready',
						panelId: targetId,
					};
		}
		case 'focus-visible':
		case 'swap-visible': {
			const mode: PanelVisualSelectionMode = command === 'focus-visible' ? 'focus' : 'swap';
			const selection = startPanelVisualSelection({
				maximizedPanelId: activeTab.maximizedPanelId,
				mode,
				root: activeTab.root,
				sourcePanelId: panelId,
				tabId: activeTabId,
			});
			if (selection.kind === 'unavailable') {
				return {
					kind: 'unavailable',
					reason: PANEL_VISUAL_SELECTION_UNAVAILABLE_REASON_BY_REASON[selection.reason],
				};
			}
			if (selection.kind === 'direct') {
				return selection.command.kind === 'focus'
					? {
							actionId: PANEL_ACTION_IDS.focus,
							input: { panelId: selection.command.targetPanelId },
							kind: 'ready',
							panelId: selection.command.targetPanelId,
						}
					: {
							actionId: PANEL_ACTION_IDS.swap,
							input: {
								panelId: selection.command.sourcePanelId,
								targetPanelId: selection.command.targetPanelId,
							},
							kind: 'ready',
							panelId: selection.command.sourcePanelId,
						};
			}
			return {
				actionId: PANEL_ACTION_IDS.startVisualSelection,
				input: { mode, panelId },
				kind: 'ready',
				panelId,
			};
		}
		case 'move-down':
		case 'move-left':
		case 'move-right':
		case 'move-up': {
			if (activeTab.maximizedPanelId !== null) {
				return { kind: 'unavailable', reason: 'panel-maximized' };
			}
			const direction = PANEL_MOVE_DIRECTION_BY_COMMAND[command];
			const directionalTargetPanelId = resolveDirectionalPanelFocus(
				activeTab.root,
				panelId,
				direction,
			);
			return directionalTargetPanelId === null
				? { direction, kind: 'unavailable', reason: 'directional-neighbor-unavailable' }
				: {
						actionId: PANEL_ACTION_IDS.swap,
						input: { panelId, targetPanelId: directionalTargetPanelId },
						kind: 'ready',
						panelId,
					};
		}
	}
}
