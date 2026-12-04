import { describe, expect, it } from 'vitest';
import { terminalPresentationId } from '@orchbee/workbench-client-protocol';

import { WORKBENCH_ACTION_IDS } from '../../actions/workbench-action-ids';
import {
	CHILD_TERMINAL_DRAWER_ACTION_IDS,
	PANEL_ACTION_IDS,
} from '../../components/workbench-panel-workspace/actions/panel-action-contracts';
import {
	transitionPanelWorkspace,
	type PanelWorkspaceState,
} from '../../components/workbench-panel-workspace/model/panel-workspace-state';
import { resolveActiveTerminalCommand } from '../resolveActiveTerminalCommand';
import {
	activeTerminalContext,
	createSnapshotRuntime,
	fixturePanelId,
	fixturePresentationId,
	fixtureTabId,
	oneWorkspaceSnapshot,
	snapshotPanel,
	snapshotPresentation,
	snapshotSplit,
	snapshotTab,
	type FixtureRecord,
} from '../../../__tests__/server-workbench-snapshot';

const TAB_ID = fixtureTabId(1);
const PANEL_1 = fixturePanelId(1);
const PANEL_2 = fixturePanelId(2);
const PANEL_3 = fixturePanelId(3);
const CHILD_ID = terminalPresentationId(fixturePresentationId(2));
const TERMINAL_CONTEXT_ID = 'terminal-context-1';

describe('resolveActiveTerminalCommand', () => {
	it('closes the whole Panel from its main terminal, whether or not it is the last one', () => {
		expect(resolve(initialState(), 'close')).toEqual({
			actionId: PANEL_ACTION_IDS.close,
			input: { panelId: PANEL_1, tabId: TAB_ID },
			kind: 'ready',
			panelId: PANEL_1,
		});
		expect(resolve(twoPanels(), 'close')).toMatchObject({
			actionId: PANEL_ACTION_IDS.close,
			input: { panelId: PANEL_2, tabId: TAB_ID },
		});
	});

	it('closes only the child terminal the drawer shows, never its Panel', () => {
		const withChild = panelState(
			snapshotPanel(1, snapshotPresentation(1), [snapshotPresentation(2)]),
		);
		expect(resolve(withChild, 'close')).toMatchObject({ actionId: PANEL_ACTION_IDS.close });
		const activated = transitionPanelWorkspace(withChild, {
			childPresentationId: CHILD_ID,
			panelId: PANEL_1,
			tabId: TAB_ID,
			type: 'child-terminal-activated',
		});
		expect(resolve(activated.state, 'close')).toEqual({
			actionId: WORKBENCH_ACTION_IDS.closeChildTerminalTarget,
			input: {
				panelId: PANEL_1,
				presentationId: CHILD_ID,
				tabId: TAB_ID,
				terminalContextId: TERMINAL_CONTEXT_ID,
			},
			kind: 'ready',
			panelId: PANEL_1,
		});
	});

	it('gives an explicit menu target precedence over the focused panel', () => {
		const state = twoPanels();
		expect(
			resolveActiveTerminalCommand({
				activeTabId: TAB_ID,
				command: 'split-below',
				state,
				targetPanelId: PANEL_1,
				terminalContextId: TERMINAL_CONTEXT_ID,
			}),
		).toEqual({
			actionId: PANEL_ACTION_IDS.split,
			input: { direction: 'below', panelId: PANEL_1 },
			kind: 'ready',
			panelId: PANEL_1,
		});
	});

	it('resolves directional split and guarded maximization operations', () => {
		const single = initialState();
		expect(resolve(single, 'split-right')).toMatchObject({
			actionId: PANEL_ACTION_IDS.split,
			input: { direction: 'right', panelId: PANEL_1 },
		});
		expect(resolve(single, 'toggle-maximization')).toEqual({
			kind: 'unavailable',
			reason: 'requires-multiple-panels',
		});

		const split = twoPanels();
		expect(resolve(split, 'toggle-maximization')).toEqual({
			actionId: PANEL_ACTION_IDS.toggleMaximization,
			input: { panelId: PANEL_2 },
			kind: 'ready',
			panelId: PANEL_2,
		});
	});

	it('resolves whole-Tab equalization through one exact live Panel target', () => {
		const single = initialState();
		expect(resolve(single, 'equalize')).toEqual({
			kind: 'unavailable',
			reason: 'requires-multiple-panels',
		});

		const split = twoPanels();
		expect(resolve(split, 'equalize')).toEqual({
			actionId: PANEL_ACTION_IDS.equalize,
			input: { panelId: PANEL_2 },
			kind: 'ready',
			panelId: PANEL_2,
		});
		expect(
			resolveActiveTerminalCommand({
				activeTabId: TAB_ID,
				command: 'equalize',
				state: split,
				targetPanelId: PANEL_1,
				terminalContextId: TERMINAL_CONTEXT_ID,
			}),
		).toMatchObject({ input: { panelId: PANEL_1 }, kind: 'ready', panelId: PANEL_1 });

		const maximized = transitionPanelWorkspace(split, {
			panelId: PANEL_2,
			tabId: TAB_ID,
			type: 'panel-maximization-toggled',
		}).state;
		expect(resolve(maximized, 'equalize')).toEqual({
			kind: 'unavailable',
			reason: 'panel-maximized',
		});
	});

	it('resolves directional focus to the neighboring Panel and rejects outer edges', () => {
		const split = twoPanels();
		expect(resolve(split, 'focus-left')).toEqual({
			actionId: PANEL_ACTION_IDS.focus,
			input: { panelId: PANEL_1 },
			kind: 'ready',
			panelId: PANEL_1,
		});
		expect(resolve(split, 'focus-right')).toEqual({
			direction: 'right',
			kind: 'unavailable',
			reason: 'directional-neighbor-unavailable',
		});
	});

	it('keeps directional focus unavailable while a Panel is maximized', () => {
		const split = twoPanels();
		const maximized = transitionPanelWorkspace(split, {
			panelId: PANEL_2,
			tabId: TAB_ID,
			type: 'panel-maximization-toggled',
		}).state;

		expect(resolve(maximized, 'focus-left')).toEqual({
			kind: 'unavailable',
			reason: 'panel-maximized',
		});
	});

	it('cycles focus in canonical Panel order and wraps both boundaries', () => {
		const split = twoPanels();

		expect(resolve(split, 'focus-next')).toEqual({
			actionId: PANEL_ACTION_IDS.focus,
			input: { panelId: PANEL_1 },
			kind: 'ready',
			panelId: PANEL_1,
		});
		expect(resolve(split, 'focus-previous')).toEqual({
			actionId: PANEL_ACTION_IDS.focus,
			input: { panelId: PANEL_1 },
			kind: 'ready',
			panelId: PANEL_1,
		});

		const refocused = transitionPanelWorkspace(split, {
			panelId: PANEL_1,
			tabId: TAB_ID,
			type: 'panel-focused',
		}).state;
		expect(resolve(refocused, 'focus-next')).toMatchObject({ panelId: PANEL_2 });
		expect(resolve(refocused, 'focus-previous')).toMatchObject({ panelId: PANEL_2 });
	});

	it('cycles the shown terminal in the bottom bar order and wraps through the main terminal', () => {
		expect(resolve(initialState(), 'child-terminal-next')).toEqual({
			kind: 'unavailable',
			reason: 'requires-child-terminals',
		});

		const lastChildId = terminalPresentationId(fixturePresentationId(3));
		const children = panelState(
			snapshotPanel(1, snapshotPresentation(1), [snapshotPresentation(2), snapshotPresentation(3)]),
		);
		expect(resolve(children, 'child-terminal-next')).toEqual({
			actionId: PANEL_ACTION_IDS.activateChildTerminal,
			input: { childPresentationId: CHILD_ID, panelId: PANEL_1 },
			kind: 'ready',
			panelId: PANEL_1,
		});
		expect(resolve(children, 'child-terminal-previous')).toMatchObject({
			actionId: PANEL_ACTION_IDS.activateChildTerminal,
			input: { childPresentationId: lastChildId },
		});

		const showingLast = transitionPanelWorkspace(children, {
			childPresentationId: lastChildId,
			panelId: PANEL_1,
			tabId: TAB_ID,
			type: 'child-terminal-activated',
		}).state;
		expect(resolve(showingLast, 'child-terminal-next')).toEqual({
			actionId: PANEL_ACTION_IDS.showPrimaryTerminal,
			input: { panelId: PANEL_1 },
			kind: 'ready',
			panelId: PANEL_1,
		});
		expect(resolve(showingLast, 'child-terminal-previous')).toMatchObject({
			actionId: PANEL_ACTION_IDS.activateChildTerminal,
			input: { childPresentationId: CHILD_ID },
		});
	});

	it('keeps cyclic focus unavailable for singleton and maximized layouts', () => {
		expect(resolve(initialState(), 'focus-next')).toEqual({
			kind: 'unavailable',
			reason: 'requires-multiple-panels',
		});

		const split = twoPanels();
		const maximized = transitionPanelWorkspace(split, {
			panelId: PANEL_2,
			tabId: TAB_ID,
			type: 'panel-maximization-toggled',
		}).state;
		expect(resolve(maximized, 'focus-previous')).toEqual({
			kind: 'unavailable',
			reason: 'panel-maximized',
		});
	});

	it('focuses or swaps the sole other Panel directly without starting a visual session', () => {
		const split = twoPanels();

		expect(resolve(split, 'focus-visible')).toEqual({
			actionId: PANEL_ACTION_IDS.focus,
			input: { panelId: PANEL_1 },
			kind: 'ready',
			panelId: PANEL_1,
		});
		expect(resolve(split, 'swap-visible')).toEqual({
			actionId: PANEL_ACTION_IDS.swap,
			input: { panelId: PANEL_2, targetPanelId: PANEL_1 },
			kind: 'ready',
			panelId: PANEL_2,
		});
	});

	it('starts a labeled visual session for three or more Panels', () => {
		const layout = threePanels();

		expect(resolve(layout, 'focus-visible')).toEqual({
			actionId: PANEL_ACTION_IDS.startVisualSelection,
			input: { mode: 'focus', panelId: PANEL_3 },
			kind: 'ready',
			panelId: PANEL_3,
		});
		expect(resolve(layout, 'swap-visible')).toEqual({
			actionId: PANEL_ACTION_IDS.startVisualSelection,
			input: { mode: 'swap', panelId: PANEL_3 },
			kind: 'ready',
			panelId: PANEL_3,
		});
	});

	it('keeps visual selection unavailable for singleton and maximized layouts', () => {
		expect(resolve(initialState(), 'focus-visible')).toEqual({
			kind: 'unavailable',
			reason: 'requires-multiple-panels',
		});

		const split = twoPanels();
		const maximized = transitionPanelWorkspace(split, {
			panelId: PANEL_2,
			tabId: TAB_ID,
			type: 'panel-maximization-toggled',
		}).state;
		expect(resolve(maximized, 'swap-visible')).toEqual({
			kind: 'unavailable',
			reason: 'panel-maximized',
		});
	});

	it('resolves directional movement to an exact source and neighboring Panel swap', () => {
		const split = twoPanels();

		expect(resolve(split, 'move-left')).toEqual({
			actionId: PANEL_ACTION_IDS.swap,
			input: { panelId: PANEL_2, targetPanelId: PANEL_1 },
			kind: 'ready',
			panelId: PANEL_2,
		});
		expect(resolve(split, 'move-right')).toEqual({
			direction: 'right',
			kind: 'unavailable',
			reason: 'directional-neighbor-unavailable',
		});
	});

	it('keeps directional movement unavailable while a Panel is maximized', () => {
		const split = twoPanels();
		const maximized = transitionPanelWorkspace(split, {
			panelId: PANEL_2,
			tabId: TAB_ID,
			type: 'panel-maximization-toggled',
		}).state;

		expect(resolve(maximized, 'move-left')).toEqual({
			kind: 'unavailable',
			reason: 'panel-maximized',
		});
	});

	it('gives Up and Down to a shown child terminal drawer, divider or not, and Left and Right never', () => {
		const withChild = transitionPanelWorkspace(
			panelState(snapshotPanel(1, snapshotPresentation(1), [snapshotPresentation(2)])),
			{
				childPresentationId: CHILD_ID,
				panelId: PANEL_1,
				tabId: TAB_ID,
				type: 'child-terminal-activated',
			},
		).state;
		expect(resolve(initialState(), 'resize-up')).toEqual({
			kind: 'unavailable',
			reason: 'divider-unavailable',
		});
		expect(resolve(withChild, 'resize-up')).toEqual({
			actionId: CHILD_TERMINAL_DRAWER_ACTION_IDS.moveEdge,
			input: { direction: 'up', panelId: PANEL_1 },
			kind: 'ready',
			panelId: PANEL_1,
		});
		expect(resolve(withChild, 'resize-down')).toMatchObject({
			actionId: CHILD_TERMINAL_DRAWER_ACTION_IDS.moveEdge,
			input: { direction: 'down', panelId: PANEL_1 },
		});
		expect(resolve(withChild, 'resize-left')).toEqual({
			kind: 'unavailable',
			reason: 'divider-unavailable',
		});

		const maximizedWithChild = transitionPanelWorkspace(
			transitionPanelWorkspace(
				panelState(
					snapshotSplit(
						1,
						'vertical',
						snapshotPanel(1),
						snapshotPanel(2, snapshotPresentation(3), [snapshotPresentation(4)]),
					),
					PANEL_2,
				),
				{
					childPresentationId: terminalPresentationId(fixturePresentationId(4)),
					panelId: PANEL_2,
					tabId: TAB_ID,
					type: 'child-terminal-activated',
				},
			).state,
			{ panelId: PANEL_2, tabId: TAB_ID, type: 'panel-maximization-toggled' },
		).state;
		expect(resolve(maximizedWithChild, 'resize-up')).toMatchObject({
			actionId: CHILD_TERMINAL_DRAWER_ACTION_IDS.moveEdge,
			input: { direction: 'up', panelId: PANEL_2 },
		});
		expect(resolve(maximizedWithChild, 'resize-left')).toEqual({
			kind: 'unavailable',
			reason: 'panel-maximized',
		});
	});

	it('rejects absent, stale, and cross-Tab targets without preparing an operation', () => {
		const state = initialState();
		expect(
			resolveActiveTerminalCommand({
				activeTabId: null,
				command: 'close',
				state,
				targetPanelId: null,
				terminalContextId: TERMINAL_CONTEXT_ID,
			}),
		).toEqual({ kind: 'unavailable', reason: 'active-tab-unavailable' });
		expect(
			resolveActiveTerminalCommand({
				activeTabId: 'missing-tab',
				command: 'close',
				state,
				targetPanelId: null,
				terminalContextId: TERMINAL_CONTEXT_ID,
			}),
		).toEqual({ kind: 'unavailable', reason: 'active-tab-unavailable' });
		expect(
			resolveActiveTerminalCommand({
				activeTabId: TAB_ID,
				command: 'close',
				state,
				targetPanelId: 'missing-panel',
				terminalContextId: TERMINAL_CONTEXT_ID,
			}),
		).toEqual({ kind: 'unavailable', reason: 'panel-unavailable' });
	});
});

function panelState(root: FixtureRecord, focusedPanelId?: string): PanelWorkspaceState {
	const state = activeTerminalContext(
		createSnapshotRuntime(oneWorkspaceSnapshot(1, [snapshotTab(1, root)])),
	).panelWorkspaceStore.getSnapshot();
	return focusedPanelId === undefined
		? state
		: transitionPanelWorkspace(state, {
				panelId: focusedPanelId,
				tabId: TAB_ID,
				type: 'panel-focused',
			}).state;
}

function initialState(): PanelWorkspaceState {
	return panelState(snapshotPanel(1));
}

/** Panel 1 left of Panel 2, which has focus. */
function twoPanels(): PanelWorkspaceState {
	return panelState(snapshotSplit(1, 'horizontal', snapshotPanel(1), snapshotPanel(2)), PANEL_2);
}

/** Panels 1, 2, and 3 from left to right; Panel 3 has focus. */
function threePanels(): PanelWorkspaceState {
	return panelState(
		snapshotSplit(
			1,
			'horizontal',
			snapshotPanel(1),
			snapshotSplit(2, 'horizontal', snapshotPanel(2), snapshotPanel(3)),
		),
		PANEL_3,
	);
}

function resolve(
	state: PanelWorkspaceState,
	command: Parameters<typeof resolveActiveTerminalCommand>[0]['command'],
) {
	return resolveActiveTerminalCommand({
		activeTabId: TAB_ID,
		command,
		state,
		targetPanelId: null,
		terminalContextId: TERMINAL_CONTEXT_ID,
	});
}
