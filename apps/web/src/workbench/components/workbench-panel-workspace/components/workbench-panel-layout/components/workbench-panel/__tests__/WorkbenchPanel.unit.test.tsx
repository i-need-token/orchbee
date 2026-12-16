import { ActionRuntime } from '@orchbee/actions';
import { OrchbeeI18nProvider } from '@orchbee/i18n';
import { TooltipProvider } from '@orchbee/ui/components';
import { createElement, createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
	terminalPresentationId,
	type TerminalPresentationId,
} from '@orchbee/workbench-client-protocol';

import type { PanelLayoutNode, PanelLeaf } from '../../../../../model/panel-workspace-state';
import { terminalPanelLeaf } from '../../../../../model/__tests__/terminalPanelLeaf';
import type { WorkbenchPanelWorkspaceView } from '../../../../../types/panel-workspace-view';
import type { TerminalTabPresentationLayer } from '../../../../../types/terminal-tab-presentation-layer';
import type { WorkbenchTerminalSurfaceProps } from '../../../../../../../types/workbench-terminal-surface';
import type { WorkbenchAgentStatusView } from '../../../../../../../utils/formatWorkbenchAgentStatus';
import { WorkbenchPanel } from '../WorkbenchPanel';

const primaryPresentation = {
	currentCwd: null,
	lifecycle: { kind: 'running' },
	naturalTitle: null,
	presentationId: terminalPresentationId('terminal-1'),
	title: 'Terminal 1',
} as const;
const childTerminal = {
	currentCwd: null,
	lifecycle: { kind: 'running' },
	naturalTitle: null,
	presentationId: terminalPresentationId('terminal-2'),
	title: 'Terminal 2',
} as const;
const otherPanel = terminalPanelLeaf('panel-2', {
	activeChildPresentationId: null,
	childPresentations: [],
	primaryPresentation: {
		currentCwd: null,
		lifecycle: { kind: 'running' },
		naturalTitle: null,
		presentationId: terminalPresentationId('terminal-3'),
		title: 'Terminal 3',
	},
});
const layer: TerminalTabPresentationLayer = {
	epoch: 0,
	mode: 'active',
	reportPresentationReady: () => undefined,
};
const NO_AGENT_STATUSES: ReadonlyMap<string, WorkbenchAgentStatusView> = new Map();

interface RenderPanelOptions {
	readonly agentStatuses?: ReadonlyMap<string, WorkbenchAgentStatusView>;
	readonly dragging?: boolean;
	readonly focused?: boolean;
	readonly layoutSettled?: boolean;
}

function TestTerminalSurface({ autoFocus }: WorkbenchTerminalSurfaceProps) {
	return createElement('div', { 'data-terminal-auto-focus': String(autoFocus) });
}

function createPanel(activeChildPresentationId: TerminalPresentationId | null): PanelLeaf {
	return terminalPanelLeaf('panel-1', {
		activeChildPresentationId,
		childPresentations: activeChildPresentationId === null ? [] : [childTerminal],
		primaryPresentation,
	});
}

function renderPanel(
	panel: PanelLeaf,
	panelCount: number,
	options: RenderPanelOptions = {},
): string {
	const root: PanelLayoutNode =
		panelCount === 1
			? panel
			: {
					children: [
						{ id: panel.id, node: panel, weight: 50 },
						{ id: otherPanel.id, node: otherPanel, weight: 50 },
					],
					id: 'split-1',
					kind: 'split',
					orientation: 'horizontal',
				};
	const tab = {
		focusedPanelId: options.focused === false ? otherPanel.id : panel.id,
		maximizedPanelId: null,
		panelFocusHistory: [options.focused === false ? otherPanel.id : panel.id],
		root,
		tabId: 'tab-a',
	} as const;
	const actionRuntime = new ActionRuntime();
	const view: WorkbenchPanelWorkspaceView = {
		actionRuntime,
		actionScope: actionRuntime.createScope('test.workbench'),
		admitTerminalBellEffect: () => true,
		activateChildTerminal: () => undefined,
		activeTab: tab,
		cancelPanelVisualSelection: () => undefined,
		cancelClose: () => undefined,
		canCloseChildTerminal: true,
		canCloseContent: false,
		unsavedContents: new Set(),
		childTerminalCreation: () => undefined,
		childTerminalDrawerStart: null,
		resizeChildTerminalDrawer: () => undefined,
		panelMachineMenu: () => undefined,
		closeChildTerminal: () => undefined,
		closeContent: () => undefined,
		contentDrags: undefined,
		contentMoveGroups: undefined,
		contentMoveTarget: null,
		closeContentMoveMenu: () => undefined,
		createContentTerminal: undefined,
		floatPanel: undefined,
		requestTerminalFocus: () => undefined,
		renamePanel: () => undefined,
		confirmClose: () => undefined,
		createTerminalTab: () => undefined,
		displayedRoot: panel,
		focusPanel: () => undefined,
		handlePanelVisualSelectionKeyDown: () => undefined,
		handlePanelVisualSelectionPointerDown: () => undefined,
		machineMarks: null,
		maximizedPanelId: null,
		messages: {
			cancel: 'Cancel',
			childPresentationsLabel: 'Child terminals',
			close: 'Close',
			rename: 'Rename',
			closeLastPanel: "This is the Tab's last Panel, so the Tab closes too.",
			closeTab: (title) => `Tab: ${title}`,
			closeTitle: 'Close Panel?',
			closeChildTerminal: (name: string) => `Close ${name}`,
			closeContent: (name: string) => `Close ${name}`,
			revealContentInFileBar: 'Reveal in File Bar',
			contentsLabel: 'Contents of this Panel',
			contentsOverflow: (count) => `${count} more`,
			contentsOverflowLabel: (count) => `${count} more contents`,
			collapseChildTerminal: 'Collapse',
			closeWarning: () => 'Ends 1 terminal.',
			maximize: 'Maximize',
			more: 'Panel options',
			restore: 'Restore',
			newChildTerminal: 'New child terminal',
			overflow: (count) => `+${count}`,
			overflowLabel: (count) => `${count} more child terminals`,
			startInNewChildTerminal: 'Start in new child terminal',
			splitBelow: 'Split below',
			splitRight: 'Split right',
			contentMove: 'Move to',
			contentMoveAction: 'Move Content To…',
			contentMoveRows: {
				aloneInTab: 'Already alone in its Tab',
				aloneInWindow: 'Already alone in a floating window',
				area: 'New Tab in Area',
				float: 'New floating window',
				floatingWindow: 'Floating window',
				intoTab: 'Into Tab',
				joinPanel: 'Join Panel',
				layout: 'Layout',
				maximized: 'Restore the Panel first',
				newTab: 'New Tab',
				noOtherPanel: 'No other Panel in this Tab',
				noOtherTab: 'No other Tab in this Area',
				onlyContent: 'The Panel holds only this',
				place: ({ cell }) => cell,
				splitBelow: 'Split below',
				splitRight: 'Split right',
				workspace: 'Other Workspace',
			},
			floatPanel: 'Float Panel',
			panelAlreadyFloating: 'Already a floating window',
			newContentTerminal: 'New terminal in this Panel',
			contentDrop: {
				join: (name) => `Join Panel “${name}”`,
				reorder: 'Move here',
				splitAbove: 'Split Panel up',
				splitBelow: 'Split Panel down',
				splitLeft: 'Split Panel left',
				splitRight: 'Split Panel right',
			},
			visualSelectionFocusLabel: 'Choose a panel to focus.',
			visualSelectionFocusTarget: (label) => `Focus panel ${label}`,
			visualSelectionSwapLabel: 'Choose a panel to swap.',
			visualSelectionSwapTarget: (label) => `Swap with panel ${label}`,
		},
		panelCount,
		panelDrag: {
			draggingPanelId: options.dragging === true ? panel.id : null,
			dropTarget: null,
			emptiesWindow: false,
			ghost: null,
			previewRoot: options.dragging === true ? panel : null,
			sourceRevision: null,
		},
		panelVisualSelection: null,
		panelVisualSelectionLabel: undefined,
		pendingClose: null,
		presentationAgentStatuses: options.agentStatuses ?? NO_AGENT_STATUSES,
		releasePanelDragHold: () => undefined,
		requestClose: () => undefined,
		sharedSplitResize: { commit: () => Promise.resolve(), minimumChildPercent: 10 },
		showContent: () => undefined,
		showPrimaryTerminal: () => undefined,
		shortcutLabelForAction: () => undefined,
		splitPanel: () => null,
		startPanelDrag: () => undefined,
		state: {
			tabs: [tab],
		},
		terminalMenuEntries: () => [],
		togglePanelMaximization: () => undefined,
		workspaceReference: createRef<HTMLDivElement>(),
	};
	return renderToStaticMarkup(
		createElement(
			OrchbeeI18nProvider,
			{ locale: 'en-US' },
			createElement(
				TooltipProvider,
				null,
				createElement(WorkbenchPanel, {
					layer,
					layoutSettled: options.layoutSettled ?? true,
					panel,
					terminalAutoFocusAllowed: true,
					terminalFocusRequest: null,
					terminalSurface: TestTerminalSurface,
					view,
				}),
			),
		),
	);
}

describe('WorkbenchPanel', () => {
	it('gives a singleton primary terminal the full panel without chrome', () => {
		const markup = renderPanel(createPanel(null), 1);

		expect(markup).toContain('data-terminal-role="primary"');
		expect(markup).toContain('data-terminal-presentation-id="terminal-1"');
		expect(markup).not.toContain('data-slot="workbench-panel-header"');
		expect(markup).not.toContain('data-slot="workbench-panel-bottom-bar"');
		expect(markup).not.toContain('data-slot="workbench-panel-focus-scrim"');
	});

	it('gives a singleton Panel with a child terminal its bottom bar and no header', () => {
		const markup = renderPanel(createPanel(terminalPresentationId('terminal-2')), 1);

		expect(markup).toContain('data-terminal-role="child"');
		expect(markup).not.toContain('data-slot="workbench-panel-header"');
		expect(markup).toContain('data-slot="workbench-panel-bottom-bar"');
		expect(markup).not.toContain('data-icon="arrow-left"');
	});

	it('shows panel options for a primary terminal in a split layout', () => {
		const markup = renderPanel(createPanel(null), 2);

		expect(markup).toContain('data-slot="workbench-panel-header"');
		expect(markup).toContain('data-slot="context-menu-trigger"');
		expect(markup).toContain('data-drag-enabled="true"');
		expect(markup).toContain('data-icon="ellipsis"');
		expect(markup).not.toContain('data-icon="more-vertical"');
		expect(markup).not.toContain('data-icon="arrow-left"');
		expect(markup).not.toContain('data-icon="search"');
	});

	it('masks only a non-focused panel when the workspace is split', () => {
		const focusedMarkup = renderPanel(createPanel(null), 2);
		const inactiveMarkup = renderPanel(createPanel(null), 2, { focused: false });

		expect(focusedMarkup).toContain('data-focused="true"');
		expect(focusedMarkup).not.toContain('data-slot="workbench-panel-focus-scrim"');
		expect(inactiveMarkup).toContain('data-inactive="true"');
		expect(inactiveMarkup).toContain('data-slot="workbench-panel-focus-scrim"');
	});

	it('projects terminal auto focus only to the focused panel', () => {
		const focusedMarkup = renderPanel(createPanel(null), 2);
		const inactiveMarkup = renderPanel(createPanel(null), 2, { focused: false });
		const unsettledMarkup = renderPanel(createPanel(null), 2, { layoutSettled: false });

		expect(focusedMarkup).toContain('data-terminal-auto-focus="true"');
		expect(inactiveMarkup).toContain('data-terminal-auto-focus="false"');
		expect(unsettledMarkup).toContain('data-terminal-auto-focus="false"');
	});

	it('renders only an empty framed placeholder at the projected drop position', () => {
		const markup = renderPanel(createPanel(null), 2, { dragging: true });

		expect(markup).toContain('data-slot="workbench-panel-drop-placeholder"');
		expect(markup).not.toContain('data-slot="workbench-panel-header"');
		expect(markup).not.toContain('data-slot="workbench-terminal-viewport"');
	});

	it('leads a split Panel title with its Agent state glyph, and shows none without an Agent', () => {
		const doneStatus: WorkbenchAgentStatusView = {
			shape: 'hex',
			status: 'Done',
			tone: 'success',
		};
		const withAgent = renderPanel(createPanel(null), 2, {
			agentStatuses: new Map([[primaryPresentation.presentationId, doneStatus]]),
		});
		const withoutAgent = renderPanel(createPanel(null), 2);

		const glyphAt = withAgent.indexOf('data-agent-state-glyph');
		expect(glyphAt).toBeGreaterThan(-1);
		expect(glyphAt).toBeLessThan(withAgent.indexOf('data-slot="workbench-panel-header-title"'));
		expect(withAgent).toContain('data-tone="success"');
		expect(withAgent).toContain('aria-label="Done"');
		expect(withoutAgent).toContain('data-slot="workbench-panel-header-title"');
		expect(withoutAgent).not.toContain('data-agent-state-glyph');
	});
});
