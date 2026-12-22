import { describe, expect, it, vi } from 'vitest';
import { terminalPresentationId } from '@orchbee/workbench-client-protocol';

import {
	activeTerminalContext,
	createSnapshotRuntime,
	fixtureContextId,
	fixtureDirectoryId,
	fixturePanelId,
	fixturePresentationId,
	fixtureTabId,
	fixtureWorkspaceId,
	oneWorkspaceSnapshot,
	publishSnapshot,
	snapshotContext,
	snapshotDirectory,
	snapshotLayout,
	snapshotPanel,
	snapshotPresentation,
	snapshotSplit,
	snapshotTab,
	snapshotWorkspace,
	workbenchSnapshot,
} from '../../../__tests__/server-workbench-snapshot';

/** Workspace 1 holds two Tabs and Workspace 2 one, both in Directory 1. */
function twoWorkspaceSnapshot(revision: number, workspaceCount: 1 | 2 = 2) {
	return workbenchSnapshot(
		revision,
		{
			directories: [snapshotDirectory(1)],
			workspaces: [
				snapshotWorkspace(1),
				snapshotWorkspace(2, { primaryDirectoryId: fixtureDirectoryId(1) }),
			].slice(0, workspaceCount),
		},
		[
			snapshotContext(1, [snapshotTab(1), snapshotTab(2)]),
			snapshotContext(2, [snapshotTab(3)]),
		].slice(0, workspaceCount),
	);
}

function presentation(sequence: number) {
	return terminalPresentationId(fixturePresentationId(sequence));
}

describe('WorkbenchProjectWorkspaceRuntime', () => {
	it('keeps automatic names on the launched program across CWD changes until a natural title arrives', () => {
		const runtime = createSnapshotRuntime(
			oneWorkspaceSnapshot(1, [
				snapshotTab(1, snapshotPanel(1, snapshotPresentation(1, { launchProgram: 'pwsh.exe' })), {
					automaticLabel: true,
				}),
			]),
		);
		const context = activeTerminalContext(runtime);
		const title = () => context.tabModel.getSnapshot().tabs[0]?.title;
		const publishedTitle = title();

		expect(
			runtime.applyTerminalMetadataObservation(presentation(1), {
				currentDirectory: { currentCwd: '/workspace/orchbee', kind: 'reported' },
				naturalTitle: null,
			}),
		).toEqual({ kind: 'applied' });
		expect(title()).toBe('PowerShell');

		runtime.applyTerminalMetadataObservation(presentation(1), {
			currentDirectory: { kind: 'ignored' },
			naturalTitle: 'vim',
		});
		expect(title()).toBe('vim');

		runtime.applyTerminalMetadataObservation(presentation(1), {
			currentDirectory: { currentCwd: 'C:\\Users\\someone\\orchbee', kind: 'reported' },
			naturalTitle: null,
		});
		expect(title()).toBe('PowerShell');

		runtime.applyTerminalMetadataObservation(presentation(1), {
			currentDirectory: { currentCwd: null, kind: 'reported' },
			naturalTitle: null,
		});
		expect(title()).toBe(publishedTitle);
	});

	it('preserves independent terminal contexts when switching locations', () => {
		const runtime = createSnapshotRuntime(twoWorkspaceSnapshot(1));
		const firstContext = activeTerminalContext(runtime);
		expect(firstContext.tabModel.getSnapshot().tabs).toHaveLength(2);

		runtime.transition({ type: 'workspace-activated', workspaceId: fixtureWorkspaceId(2) });
		expect(activeTerminalContext(runtime).tabModel.getSnapshot().tabs).toHaveLength(1);

		runtime.transition({ type: 'workspace-activated', workspaceId: fixtureWorkspaceId(1) });
		expect(activeTerminalContext(runtime)).toBe(firstContext);
	});

	it('notifies once after an applied domain transition and not after rejection', () => {
		const runtime = createSnapshotRuntime(twoWorkspaceSnapshot(1));
		const listener = vi.fn<() => void>();
		runtime.subscribe(listener);

		runtime.transition({ type: 'workspace-activated', workspaceId: fixtureWorkspaceId(2) });
		runtime.transition({ type: 'workspace-activated', workspaceId: 'missing' });

		expect(listener).toHaveBeenCalledTimes(1);
	});

	it('observes terminal topology and releases the observer', () => {
		const runtime = createSnapshotRuntime(oneWorkspaceSnapshot(1, [snapshotTab(1)]));
		const listener = vi.fn<() => void>();
		const initialRevision = runtime.getTerminalTopologyRevision();
		const unsubscribe = runtime.subscribeTerminalTopology(listener);
		const observeTitle = (naturalTitle: string) =>
			runtime.applyTerminalMetadataObservation(presentation(1), {
				currentDirectory: { kind: 'ignored' },
				naturalTitle,
			});

		observeTitle('vim');

		expect(listener).toHaveBeenCalledOnce();
		expect(runtime.getTerminalTopologyRevision()).not.toBe(initialRevision);
		listener.mockClear();
		unsubscribe();
		observeTitle('htop');

		expect(listener).not.toHaveBeenCalled();
	});

	it('notifies Client View observers for choices this Client makes, not for Server renames', () => {
		const runtime = createSnapshotRuntime(
			oneWorkspaceSnapshot(1, [snapshotTab(1), snapshotTab(2)]),
		);
		const context = activeTerminalContext(runtime);
		const clientViewListener = vi.fn<() => void>();
		const unsubscribeClientView = runtime.subscribeClientView(clientViewListener);

		context.tabModel.selectTab(fixtureTabId(2));

		expect(clientViewListener).toHaveBeenCalledOnce();
		clientViewListener.mockClear();
		publishSnapshot(
			runtime,
			oneWorkspaceSnapshot(2, [snapshotTab(1), snapshotTab(2, undefined, { label: 'Renamed' })]),
		);
		expect(clientViewListener).not.toHaveBeenCalled();
		unsubscribeClientView();
	});

	it('moves a choice the next publication drops to what that publication still holds', () => {
		const runtime = createSnapshotRuntime(
			oneWorkspaceSnapshot(1, [snapshotTab(1), snapshotTab(2)]),
		);
		activeTerminalContext(runtime).tabModel.selectTab(fixtureTabId(2));

		publishSnapshot(runtime, oneWorkspaceSnapshot(2, [snapshotTab(1)]));

		expect(runtime.getClientView().terminalContexts[0]?.tabCollection.activeTabId).toBe(
			fixtureTabId(1),
		);
		expect(
			activeTerminalContext(runtime).panelWorkspaceStore.getSnapshot().tabs[0]?.root,
		).toMatchObject({ content: { primaryPresentation: { lifecycle: { kind: 'running' } } } });
	});

	it('keeps Panel focus history across a publication without recording it in the Client View', () => {
		const threePanels = snapshotTab(
			1,
			snapshotSplit(
				1,
				'horizontal',
				snapshotPanel(1),
				snapshotSplit(2, 'horizontal', snapshotPanel(2), snapshotPanel(3)),
			),
		);
		const runtime = createSnapshotRuntime(oneWorkspaceSnapshot(1, [threePanels]));
		const context = activeTerminalContext(runtime);
		for (const sequence of [1, 3, 2]) {
			context.panelWorkspaceStore.transition({
				panelId: fixturePanelId(sequence),
				tabId: fixtureTabId(1),
				type: 'panel-focused',
			});
		}
		const focusOrder = [fixturePanelId(1), fixturePanelId(3), fixturePanelId(2)];
		const clientView = runtime.getClientView();

		expect(JSON.stringify(clientView)).not.toContain('panelFocusHistory');
		expect(
			activeTerminalContext(
				createSnapshotRuntime(oneWorkspaceSnapshot(1, [threePanels]), { clientView }),
			).panelWorkspaceStore.getSnapshot().tabs[0]?.panelFocusHistory,
		).toEqual([fixturePanelId(2)]);

		publishSnapshot(runtime, oneWorkspaceSnapshot(2, [threePanels, snapshotTab(4)]));
		expect(
			activeTerminalContext(runtime).panelWorkspaceStore.getSnapshot().tabs[0]?.panelFocusHistory,
		).toEqual(focusOrder);
	});

	it('lets a Tab that returns after publications withheld it take up its focused and maximized Panel and shown child', () => {
		const splitTab = snapshotTab(
			1,
			snapshotSplit(
				1,
				'horizontal',
				snapshotPanel(1),
				snapshotPanel(2, snapshotPresentation(2), [snapshotPresentation(5)]),
			),
		);
		const snapshot = (revision: number) =>
			oneWorkspaceSnapshot(revision, [splitTab, snapshotTab(3)]);
		const runtime = createSnapshotRuntime(snapshot(1));
		const store = activeTerminalContext(runtime).panelWorkspaceStore;
		const secondPanel = { panelId: fixturePanelId(2), tabId: fixtureTabId(1) };
		store.transition({ ...secondPanel, type: 'panel-focused' });
		store.transition({
			...secondPanel,
			childPresentationId: presentation(5),
			type: 'child-terminal-activated',
		});
		store.transition({ ...secondPanel, type: 'panel-maximization-toggled' });
		const tabView = () =>
			runtime
				.getClientView()
				.terminalContexts[0]?.panelWorkspace.tabs.find((tab) => tab.tabId === fixtureTabId(1));
		const chosen = tabView();
		expect(chosen).toMatchObject({
			focusedPanelId: fixturePanelId(2),
			maximizedPanelId: fixturePanelId(2),
			panels: [
				{ panelId: fixturePanelId(1) },
				{ activeChildPresentationId: fixturePresentationId(5), panelId: fixturePanelId(2) },
			],
		});

		publishSnapshot(runtime, snapshot(2), [fixtureTabId(1)]);
		publishSnapshot(runtime, snapshot(3), [fixtureTabId(1)]);
		expect(tabView()).toBeUndefined();
		publishSnapshot(runtime, snapshot(4));

		expect(tabView()).toEqual(chosen);
	});

	it('crosses the Action commit point before applying a transition', () => {
		const runtime = createSnapshotRuntime(twoWorkspaceSnapshot(1));
		const initialState = runtime.getSnapshot();
		const beforeCommit = vi.fn<() => void>(() => {
			expect(runtime.getSnapshot()).toBe(initialState);
		});

		const result = runtime.transition(
			{ type: 'workspace-activated', workspaceId: fixtureWorkspaceId(2) },
			beforeCommit,
		);

		expect(result.outcome).toBe('applied');
		expect(beforeCommit).toHaveBeenCalledOnce();
		expect(runtime.getSnapshot()).not.toBe(initialState);

		const unchangedCommit = vi.fn<() => void>();
		const rejectedCommit = vi.fn<() => void>();
		runtime.transition(
			{ type: 'workspace-activated', workspaceId: fixtureWorkspaceId(2) },
			unchangedCommit,
		);
		runtime.transition({ type: 'workspace-activated', workspaceId: 'missing' }, rejectedCommit);
		expect(unchangedCommit).not.toHaveBeenCalled();
		expect(rejectedCommit).not.toHaveBeenCalled();
	});

	it('isolates observer failures after a transition', () => {
		const runtime = createSnapshotRuntime(twoWorkspaceSnapshot(1));
		const healthyListener = vi.fn<() => void>();
		runtime.subscribe(() => {
			throw new Error('observer failed');
		});
		runtime.subscribe(healthyListener);

		expect(() =>
			runtime.transition({ type: 'workspace-activated', workspaceId: fixtureWorkspaceId(2) }),
		).not.toThrow();
		expect(healthyListener).toHaveBeenCalledOnce();
		expect(runtime.getSnapshot().activeLocation).toEqual({
			kind: 'workspace',
			workspaceId: fixtureWorkspaceId(2),
		});
	});

	it('lands on the next remaining Workspace, else the previous one, and on none when all leave', () => {
		// Workspaces `sequences` in Recents, each in Directory 1 with one Tab numbered like it.
		const workspacesSnapshot = (revision: number, sequences: readonly number[]) =>
			workbenchSnapshot(
				revision,
				{
					directories: [snapshotDirectory(1)],
					workspaces: sequences.map((sequence) =>
						snapshotWorkspace(sequence, { primaryDirectoryId: fixtureDirectoryId(1) }),
					),
				},
				sequences.map((sequence) => snapshotContext(sequence, [snapshotTab(sequence)])),
			);
		const runtime = createSnapshotRuntime(workspacesSnapshot(1, [1, 2, 3]));
		runtime.transition({ type: 'workspace-activated', workspaceId: fixtureWorkspaceId(2) });

		publishSnapshot(runtime, workspacesSnapshot(2, [1, 3]));
		expect(runtime.getSnapshot().activeLocation).toEqual({
			kind: 'workspace',
			workspaceId: fixtureWorkspaceId(3),
		});

		publishSnapshot(runtime, workspacesSnapshot(3, [1]));
		expect(runtime.getSnapshot().activeLocation).toEqual({
			kind: 'workspace',
			workspaceId: fixtureWorkspaceId(1),
		});

		publishSnapshot(runtime, workspacesSnapshot(4, []));
		expect(runtime.getSnapshot().activeLocation).toEqual({ kind: 'no-workspace' });
		expect(runtime.getActiveTerminalContext()).toBeNull();
	});

	it('keeps each Workspace’s keys in the Area that has them, and hands them on as that Area leaves', () => {
		// Workspace 1 docks `docked` and floats `floating`; Workspace 5 has the one Area.
		const snapshot = (revision: number, docked: readonly number[], floating?: number) => {
			const areas = floating === undefined ? docked : [...docked, floating];
			return workbenchSnapshot(
				revision,
				{
					directories: [snapshotDirectory(1)],
					workspaces: [
						snapshotWorkspace(1, {
							layout: snapshotLayout(docked, floating),
							terminalContextId: fixtureContextId(docked[0] ?? 1),
						}),
						snapshotWorkspace(5, { primaryDirectoryId: fixtureDirectoryId(1) }),
					],
				},
				[...areas, 5].map((sequence) => snapshotContext(sequence, [snapshotTab(sequence)])),
			);
		};
		const runtime = createSnapshotRuntime(snapshot(1, [1, 2, 3], 4));
		const show = (sequence: number) =>
			runtime.transition({
				type: 'workspace-activated',
				workspaceId: fixtureWorkspaceId(sequence),
			});
		expect(runtime.getFocusedArea()).toBe(fixtureContextId(1));

		runtime.focusArea(fixtureContextId(2));
		runtime.focusArea(fixtureContextId(4));
		show(5);
		expect(runtime.getFocusedArea()).toBe(fixtureContextId(5));
		show(1);
		expect(runtime.getFocusedArea()).toBe(fixtureContextId(4));

		// The floating window closes: the docked Area that last had the keys takes them.
		publishSnapshot(runtime, snapshot(2, [1, 2, 3]));
		expect(runtime.getFocusedArea()).toBe(fixtureContextId(2));

		// That one closes too: one beside it takes them, and a new first Area does not.
		runtime.focusArea(fixtureContextId(3));
		publishSnapshot(runtime, snapshot(3, [0, 1, 2]));
		expect(runtime.getFocusedArea()).toBe(fixtureContextId(2));
	});

	it('disposes the context of a Workspace the Server no longer publishes', () => {
		const runtime = createSnapshotRuntime(twoWorkspaceSnapshot(1));
		const firstContext = activeTerminalContext(runtime);

		publishSnapshot(runtime, twoWorkspaceSnapshot(2, 1));

		expect(runtime.getTerminalContext(fixtureContextId(2))).toBeNull();
		expect(activeTerminalContext(runtime)).toBe(firstContext);
	});
});
