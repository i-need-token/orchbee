// @vitest-environment jsdom

import { ActionRuntime, defineAction, noActionInput } from '@orchbee/actions';
import { OrchbeeI18nProvider } from '@orchbee/i18n';
import type { TabStripNewTabChoice } from '@orchbee/tab-strip';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { terminalPresentationId } from '@orchbee/workbench-client-protocol';

import { TERMINAL_ACTION_IDS } from '../../../../../../../../../actions/terminal-action-contracts';
import type { WorkbenchTerminalSurfaceProps } from '../../../../../../../../../types/workbench-terminal-surface';
import type { TerminalPresentation } from '../../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../../types/panel-workspace-view';
import type { TerminalTabPresentationLayer } from '../../../../../../../types/terminal-tab-presentation-layer';
import { WorkbenchTerminalViewport } from '../WorkbenchTerminalViewport';

const clearTerminal = vi.fn<() => void>();
const terminal: TerminalPresentation = {
	currentCwd: null,
	lifecycle: { kind: 'running' },
	naturalTitle: null,
	presentationId: terminalPresentationId('terminal-1'),
	title: 'Terminal 1',
};
const layer: TerminalTabPresentationLayer = {
	epoch: 0,
	mode: 'active',
	reportPresentationReady: () => undefined,
};

function TestTerminalSurface({
	actionRuntime,
	actionScope,
	bindActionContextProvider,
}: WorkbenchTerminalSurfaceProps): React.ReactNode {
	React.useEffect(() => {
		const actionRegistration = actionRuntime.register(
			actionScope,
			defineAction({
				category: {
					id: 'terminal',
					title: { defaultMessage: 'Terminal', id: 'test.terminal.category' },
				},
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'test-terminal-clear',
					mode: 'foreground',
				},
				getAvailability: () => ({ kind: 'enabled' }),
				handler: {
					execute: (context) => {
						clearTerminal();
						context.markCommitted();
						return { kind: 'completed' };
					},
				},
				id: TERMINAL_ACTION_IDS.clear,
				input: noActionInput,
				title: { defaultMessage: 'Clear terminal', id: 'test.terminal.clear' },
			}),
		);
		const contextRegistration = bindActionContextProvider({
			capture: () => ({
				focus: { terminal: true },
				kind: 'product',
				target: { id: 'attachment-1', type: 'terminal-attachment' },
			}),
			executePrepared: (invocation) => actionRuntime.executePrepared(invocation),
			selectionText: () => null,
		});
		return () => {
			contextRegistration.dispose();
			actionRegistration.dispose();
		};
	}, [actionRuntime, actionScope, bindActionContextProvider]);

	return <textarea aria-label='Terminal input' />;
}

/** A surface whose terminal failed to start, which offers Close in its place. */
function FailedTerminalSurface({ closeTerminal }: WorkbenchTerminalSurfaceProps): React.ReactNode {
	return closeTerminal === undefined ? null : (
		<button onClick={() => closeTerminal('button')} type='button'>
			Close
		</button>
	);
}

function createView(actionRuntime: ActionRuntime): WorkbenchPanelWorkspaceView {
	return {
		actionRuntime,
		actionScope: actionRuntime.createScope('test.workbench'),
		admitTerminalBellEffect: () => true,
		contentFloatRow: () => null,
		activeTab: {
			focusedPanelId: 'panel-1',
			root: { content: { kind: 'terminal' }, id: 'panel-1', kind: 'panel' },
		},
		childTerminalCreation: () => undefined,
		panelMachineMenu: () => undefined,
		createTerminalTab: () => undefined,
		maximizedPanelId: null,
		newWebPage: () => null,
		messages: {
			close: 'Close',
			maximize: 'Maximize',
			restore: 'Restore',
			splitBelow: 'Split below',
			splitRight: 'Split right',
		},
		panelCount: 1,
		shortcutLabelForAction: (actionId: string) =>
			actionId === TERMINAL_ACTION_IDS.clear ? '⌘K' : undefined,
		splitPanel: () => null,
		togglePanelMaximization: () => undefined,
	} as unknown as WorkbenchPanelWorkspaceView;
}

/**
 * The terminal of a Panel whose menus can start `agents`, as the Workbench offers them: the first one
 * listed, the others behind More Agents.
 */
function ViewportWithAgents({
	actionRuntime,
	agents,
	lookForAgents,
}: {
	readonly actionRuntime: ActionRuntime;
	readonly agents: readonly string[];
	readonly lookForAgents: (opened: 'list' | 'panel-menu') => void;
}): React.ReactNode {
	const [view] = React.useState(() => createView(actionRuntime));
	const [first, ...others] = agents.map(
		(label): TabStripNewTabChoice => ({
			icon: 'agent',
			id: label,
			label,
			select: () => undefined,
		}),
	);
	const sections =
		first === undefined
			? undefined
			: [
					{
						choices: [first],
						id: 'agents',
						more: { choices: others, icon: 'agent' as const, label: 'More Agents' },
					},
				];
	return (
		<WorkbenchTerminalViewport
			displayed
			layer={layer}
			layoutSettled
			panelId='panel-1'
			terminal={terminal}
			terminalAutoFocusAllowed
			terminalFocusRequest={null}
			terminalRole='primary'
			terminalSurface={TestTerminalSurface}
			view={{
				...view,
				childTerminalCreation: () => ({ create: () => undefined, lookForAgents, sections }),
				messages: {
					...view.messages,
					newChildTerminal: 'New child terminal',
					startAgentInTerminal: 'Start Agent in this terminal',
				},
				presentationAgentStatuses: new Map(),
				terminalAgentStart: () => sections,
			}}
		/>
	);
}

afterEach(() => {
	cleanup();
	clearTerminal.mockReset();
	vi.unstubAllGlobals();
});

describe('WorkbenchTerminalViewport', () => {
	it('does not mount an incoming terminal surface before its ancestor layout settles', () => {
		const actionRuntime = new ActionRuntime();
		const view = createView(actionRuntime);
		const incomingLayer: TerminalTabPresentationLayer = {
			...layer,
			mode: 'incoming',
		};
		const renderViewport = (layoutSettled: boolean) => (
			<OrchbeeI18nProvider locale='en-US'>
				<WorkbenchTerminalViewport
					displayed
					layer={incomingLayer}
					layoutSettled={layoutSettled}
					panelId='panel-1'
					terminal={terminal}
					terminalAutoFocusAllowed
					terminalFocusRequest={null}
					terminalRole='primary'
					terminalSurface={TestTerminalSurface}
					view={view}
				/>
			</OrchbeeI18nProvider>
		);
		const rendered = render(renderViewport(false));

		expect(screen.queryByRole('textbox', { name: 'Terminal input' })).toBeNull();
		rendered.rerender(renderViewport(true));
		expect(screen.getByRole('textbox', { name: 'Terminal input' })).toBeDefined();

		rendered.unmount();
		actionRuntime.dispose();
	});

	it('closes the terminal Close is invoked on: a child alone, the main terminal with its Panel', async () => {
		const child: TerminalPresentation = {
			...terminal,
			presentationId: terminalPresentationId('child-1'),
			title: 'Child 1',
		};
		/** The Close a failed surface offers in its terminal's place, or the terminal menu's. */
		const findClose = async (via: 'failed page' | 'menu'): Promise<HTMLElement | null> => {
			if (via === 'failed page') return screen.queryByRole('button', { name: 'Close' });
			fireEvent.contextMenu(screen.getByRole('textbox', { name: 'Terminal input' }), {
				clientX: 20,
				clientY: 20,
			});
			await screen.findByRole('menuitem', { name: 'Split right' });
			return screen.queryByRole('menuitem', { name: 'Close' });
		};
		// A child never closes the Panel; where it cannot close alone, nothing offers Close.
		const cases = [
			{
				canCloseChildTerminal: false,
				expected: { childCloses: [], offered: true, panelCloses: [['panel-1', 'button']] },
				role: 'primary',
				shown: terminal,
				via: 'failed page',
			},
			{
				canCloseChildTerminal: false,
				expected: { childCloses: [], offered: true, panelCloses: [['panel-1', 'context-menu']] },
				role: 'primary',
				shown: terminal,
				via: 'menu',
			},
			{
				canCloseChildTerminal: true,
				expected: {
					childCloses: [['panel-1', child.presentationId]],
					offered: true,
					panelCloses: [],
				},
				role: 'child',
				shown: child,
				via: 'failed page',
			},
			{
				canCloseChildTerminal: true,
				expected: {
					childCloses: [['panel-1', child.presentationId]],
					offered: true,
					panelCloses: [],
				},
				role: 'child',
				shown: child,
				via: 'menu',
			},
			{
				canCloseChildTerminal: false,
				expected: { childCloses: [], offered: false, panelCloses: [] },
				role: 'child',
				shown: child,
				via: 'failed page',
			},
			{
				canCloseChildTerminal: false,
				expected: { childCloses: [], offered: false, panelCloses: [] },
				role: 'child',
				shown: child,
				via: 'menu',
			},
		] as const;
		for (const { canCloseChildTerminal, expected, role, shown, via } of cases) {
			const actionRuntime = new ActionRuntime();
			const closeChildTerminal = vi.fn<WorkbenchPanelWorkspaceView['closeChildTerminal']>();
			const requestClose = vi.fn<WorkbenchPanelWorkspaceView['requestClose']>();
			const rendered = render(
				<OrchbeeI18nProvider locale='en-US'>
					<WorkbenchTerminalViewport
						displayed
						layer={layer}
						layoutSettled
						panelId='panel-1'
						terminal={shown}
						terminalAutoFocusAllowed
						terminalFocusRequest={null}
						terminalRole={role}
						terminalSurface={via === 'menu' ? TestTerminalSurface : FailedTerminalSurface}
						view={{
							...createView(actionRuntime),
							canCloseChildTerminal,
							closeChildTerminal,
							requestClose,
						}}
					/>
				</OrchbeeI18nProvider>,
			);
			const close = await findClose(via);
			if (close !== null) fireEvent.click(close);

			expect({
				childCloses: closeChildTerminal.mock.calls,
				offered: close !== null,
				panelCloses: requestClose.mock.calls,
			}).toEqual(expected);
			rendered.unmount();
			actionRuntime.dispose();
		}
	});

	it('restores the same terminal input focus after Clear closes the product context menu', async () => {
		const actionRuntime = new ActionRuntime();
		const rendered = render(
			<OrchbeeI18nProvider locale='en-US'>
				<WorkbenchTerminalViewport
					displayed
					layer={layer}
					layoutSettled
					panelId='panel-1'
					terminal={terminal}
					terminalAutoFocusAllowed
					terminalFocusRequest={null}
					terminalRole='primary'
					terminalSurface={TestTerminalSurface}
					view={createView(actionRuntime)}
				/>
			</OrchbeeI18nProvider>,
		);
		const input = screen.getByRole('textbox', { name: 'Terminal input' });
		input.focus();
		expect(input.ownerDocument.activeElement).toBe(input);

		fireEvent.contextMenu(input, { clientX: 20, clientY: 20 });
		const clearItem = await screen.findByRole('menuitem', { name: /Clear terminal/u });
		expect(clearItem.textContent).toContain('⌘K');
		clearItem.focus();
		expect(input.ownerDocument.activeElement).not.toBe(input);

		fireEvent.click(clearItem);

		await waitFor(() => expect(input.ownerDocument.activeElement).toBe(input));
		expect(clearTerminal).toHaveBeenCalledOnce();
		rendered.unmount();
		actionRuntime.dispose();
	});

	it('moves no row of its open menu as an Agent is found, and lists the new one last', async () => {
		vi.stubGlobal(
			'ResizeObserver',
			class {
				disconnect() {}
				observe() {}
			},
		);
		const actionRuntime = new ActionRuntime();
		const lookForAgents = vi.fn<(opened: 'list' | 'panel-menu') => void>();
		const viewport = (agents: readonly string[]) => (
			<OrchbeeI18nProvider locale='en-US'>
				<ViewportWithAgents
					actionRuntime={actionRuntime}
					agents={agents}
					lookForAgents={lookForAgents}
				/>
			</OrchbeeI18nProvider>
		);
		const names = (menu: HTMLElement) =>
			within(menu)
				.getAllByRole('menuitem')
				.map((item) => item.textContent);
		const openMenu = async () => {
			fireEvent.contextMenu(screen.getByRole('textbox', { name: 'Terminal input' }), {
				clientX: 20,
				clientY: 20,
			});
			return screen.findByRole('menu');
		};
		const rendered = render(viewport([]));
		const menu = await openMenu();
		const before = names(menu);
		expect(before).toContain('New child terminal');
		expect(before).not.toContain('Start Agent in this terminal');
		// The first Agent ever would put a row above New child terminal, and turn that into a submenu.
		rendered.rerender(viewport(['Codex']));
		expect(names(menu)).toEqual(before);
		fireEvent.click(screen.getByRole('menuitem', { name: 'New child terminal' }));
		await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());

		rendered.rerender(viewport(['Amp', 'Pi']));
		await openMenu();
		expect(lookForAgents.mock.calls).toEqual([['panel-menu'], ['panel-menu']]);
		fireEvent.click(screen.getByRole('menuitem', { name: 'Start Agent in this terminal' }));
		fireEvent.click(await screen.findByRole('menuitem', { name: 'More Agents' }));
		const list = (await screen.findByRole('menuitem', { name: 'Pi' })).closest<HTMLElement>(
			'[role="menu"]',
		);
		if (list === null) throw new Error('The Agents stand in no menu.');
		expect(lookForAgents).toHaveBeenLastCalledWith('list');
		rendered.rerender(viewport(['Amp', 'Codex', 'Pi']));
		expect(names(list)).toEqual(['Pi', 'Codex']);
		rendered.unmount();
		actionRuntime.dispose();
	});
});
