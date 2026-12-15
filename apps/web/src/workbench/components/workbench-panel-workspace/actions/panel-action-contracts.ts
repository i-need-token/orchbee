import type { ActionInputValidation, ActionSignature } from '@orchbee/actions';
import {
	TerminalPresentationIdSchema,
	WorkbenchAgentStartProviderSchema,
	type TerminalPresentationId,
	type WorkbenchAgentStartProvider,
} from '@orchbee/workbench-client-protocol';

import type { PanelSplitDirection } from '../model/panel-workspace-state';
import type { PanelVisualSelectionMode } from '../model/panel-visual-selection';
import type { PanelResizeAdjustment } from '../model/resolvePanelResize';

export const PANEL_ACTION_IDS = {
	activateChildTerminal: 'workbench.panel.child-terminal.activate',
	close: 'workbench.panel.close',
	closeConfirmed: 'workbench.panel.close-confirmed',
	equalize: 'workbench.panel.equalize',
	focus: 'workbench.panel.focus',
	move: 'workbench.panel.move',
	resize: 'workbench.panel.resize',
	showContent: 'workbench.panel.content.show',
	showPrimaryTerminal: 'workbench.panel.primary-terminal.show',
	split: 'workbench.panel.split',
	startVisualSelection: 'workbench.panel.visual-selection.start',
	swap: 'workbench.panel.swap',
	toggleMaximization: 'workbench.panel.maximization.toggle',
} as const;

/** The child terminal drawer's own Action, which each open drawer registers for its Panel. */
export const CHILD_TERMINAL_DRAWER_ACTION_IDS = {
	moveEdge: 'workbench.panel.child-terminal-drawer.move-edge',
} as const;

export interface PanelTargetInput {
	readonly panelId: string;
}

export interface PanelCloseInput extends PanelTargetInput {
	readonly tabId: string;
}

export interface PanelChildTerminalInput extends PanelTargetInput {
	readonly childPresentationId: TerminalPresentationId;
}

/** One content of a Panel: a file by its own identity, a terminal by its main terminal's. */
export interface PanelContentInput extends PanelTargetInput {
	readonly contentId: string;
}

export interface PanelChildTerminalDrawerEdgeInput extends PanelTargetInput {
	readonly direction: 'down' | 'up';
}

export interface PanelSplitInput extends PanelTargetInput {
	/** The Agent the new Panel's terminal runs first. */
	readonly agentStart?: WorkbenchAgentStartProvider | undefined;
	readonly direction: PanelSplitDirection;
}

export interface PanelMoveInput extends PanelTargetInput {
	readonly direction: PanelSplitDirection;
	readonly targetPanelId: string;
}

export interface PanelResizeInput extends PanelTargetInput {
	readonly adjustment: PanelResizeAdjustment;
}

export interface PanelSwapInput extends PanelTargetInput {
	readonly targetPanelId: string;
}

export interface PanelVisualSelectionInput extends PanelTargetInput {
	readonly mode: PanelVisualSelectionMode;
}

export interface PanelActionCatalog {
	readonly [PANEL_ACTION_IDS.activateChildTerminal]: ActionSignature<PanelChildTerminalInput>;
	readonly [PANEL_ACTION_IDS.close]: ActionSignature<PanelCloseInput>;
	readonly [PANEL_ACTION_IDS.closeConfirmed]: ActionSignature<PanelCloseInput>;
	readonly [PANEL_ACTION_IDS.equalize]: ActionSignature<PanelTargetInput>;
	readonly [PANEL_ACTION_IDS.focus]: ActionSignature<PanelTargetInput>;
	readonly [PANEL_ACTION_IDS.move]: ActionSignature<PanelMoveInput>;
	readonly [PANEL_ACTION_IDS.resize]: ActionSignature<PanelResizeInput>;
	readonly [PANEL_ACTION_IDS.showContent]: ActionSignature<PanelContentInput>;
	readonly [PANEL_ACTION_IDS.showPrimaryTerminal]: ActionSignature<PanelTargetInput>;
	readonly [PANEL_ACTION_IDS.split]: ActionSignature<PanelSplitInput, string>;
	readonly [PANEL_ACTION_IDS.startVisualSelection]: ActionSignature<PanelVisualSelectionInput>;
	readonly [PANEL_ACTION_IDS.swap]: ActionSignature<PanelSwapInput>;
	readonly [PANEL_ACTION_IDS.toggleMaximization]: ActionSignature<PanelTargetInput>;
}

export interface ChildTerminalDrawerActionCatalog {
	readonly [CHILD_TERMINAL_DRAWER_ACTION_IDS.moveEdge]: ActionSignature<PanelChildTerminalDrawerEdgeInput>;
}

function isRecord(input: unknown): input is Readonly<Record<string, unknown>> {
	return typeof input === 'object' && input !== null && !Array.isArray(input);
}

function isDirection(input: unknown): input is PanelSplitDirection {
	return input === 'above' || input === 'below' || input === 'left' || input === 'right';
}

function isResizeAdjustment(input: unknown): input is PanelResizeAdjustment {
	return input === 'narrower' || input === 'shorter' || input === 'taller' || input === 'wider';
}

export const panelTargetInput: ActionInputValidation<PanelTargetInput> = {
	name: 'PanelTargetInput',
	parse: (input) =>
		isRecord(input) && typeof input['panelId'] === 'string'
			? { success: true, data: { panelId: input['panelId'] } }
			: { success: false, code: 'expected-panel-target' },
};

export const panelVisualSelectionInput: ActionInputValidation<PanelVisualSelectionInput> = {
	name: 'PanelVisualSelectionInput',
	parse: (input) =>
		isRecord(input) &&
		typeof input['panelId'] === 'string' &&
		(input['mode'] === 'focus' || input['mode'] === 'swap')
			? { success: true, data: { mode: input['mode'], panelId: input['panelId'] } }
			: { success: false, code: 'expected-panel-visual-selection' },
};

export const panelCloseInput: ActionInputValidation<PanelCloseInput> = {
	name: 'PanelCloseInput',
	parse: (input) =>
		isRecord(input) && typeof input['panelId'] === 'string' && typeof input['tabId'] === 'string'
			? { success: true, data: { panelId: input['panelId'], tabId: input['tabId'] } }
			: { success: false, code: 'expected-panel-close-target' },
};

export const panelContentInput: ActionInputValidation<PanelContentInput> = {
	name: 'PanelContentInput',
	parse: (input) =>
		isRecord(input) &&
		typeof input['panelId'] === 'string' &&
		typeof input['contentId'] === 'string'
			? { success: true, data: { contentId: input['contentId'], panelId: input['panelId'] } }
			: { success: false, code: 'expected-panel-content' },
};

export const panelChildTerminalInput: ActionInputValidation<PanelChildTerminalInput> = {
	name: 'PanelChildTerminalInput',
	parse: (input) => {
		if (!isRecord(input) || typeof input['panelId'] !== 'string') {
			return { success: false, code: 'expected-panel-child-terminal' };
		}
		const childPresentation = TerminalPresentationIdSchema.safeParse(input['childPresentationId']);
		return childPresentation.success
			? {
					success: true,
					data: {
						childPresentationId: childPresentation.data,
						panelId: input['panelId'],
					},
				}
			: { success: false, code: 'expected-panel-child-terminal' };
	},
};

export const panelChildTerminalDrawerEdgeInput: ActionInputValidation<PanelChildTerminalDrawerEdgeInput> =
	{
		name: 'PanelChildTerminalDrawerEdgeInput',
		parse: (input) =>
			isRecord(input) &&
			typeof input['panelId'] === 'string' &&
			(input['direction'] === 'down' || input['direction'] === 'up')
				? { success: true, data: { direction: input['direction'], panelId: input['panelId'] } }
				: { success: false, code: 'expected-panel-child-terminal-drawer-edge' },
	};

export const panelSplitInput: ActionInputValidation<PanelSplitInput> = {
	name: 'PanelSplitInput',
	parse: (input) => {
		if (
			!isRecord(input) ||
			typeof input['panelId'] !== 'string' ||
			!isDirection(input['direction'])
		) {
			return { success: false, code: 'expected-panel-split' };
		}
		const agentStart = WorkbenchAgentStartProviderSchema.optional().safeParse(input['agentStart']);
		return agentStart.success
			? {
					success: true,
					data: {
						...(agentStart.data === undefined ? {} : { agentStart: agentStart.data }),
						direction: input['direction'],
						panelId: input['panelId'],
					},
				}
			: { success: false, code: 'expected-panel-split' };
	},
};

export const panelMoveInput: ActionInputValidation<PanelMoveInput> = {
	name: 'PanelMoveInput',
	parse: (input) =>
		isRecord(input) &&
		typeof input['panelId'] === 'string' &&
		typeof input['targetPanelId'] === 'string' &&
		isDirection(input['direction'])
			? {
					success: true,
					data: {
						direction: input['direction'],
						panelId: input['panelId'],
						targetPanelId: input['targetPanelId'],
					},
				}
			: { success: false, code: 'expected-panel-move' },
};

export const panelResizeInput: ActionInputValidation<PanelResizeInput> = {
	name: 'PanelResizeInput',
	parse: (input) =>
		isRecord(input) &&
		typeof input['panelId'] === 'string' &&
		isResizeAdjustment(input['adjustment'])
			? {
					data: {
						adjustment: input['adjustment'],
						panelId: input['panelId'],
					},
					success: true,
				}
			: { success: false, code: 'expected-panel-resize' },
};

export const panelSwapInput: ActionInputValidation<PanelSwapInput> = {
	name: 'PanelSwapInput',
	parse: (input) =>
		isRecord(input) &&
		typeof input['panelId'] === 'string' &&
		typeof input['targetPanelId'] === 'string'
			? {
					data: {
						panelId: input['panelId'],
						targetPanelId: input['targetPanelId'],
					},
					success: true,
				}
			: { success: false, code: 'expected-panel-swap' },
};
