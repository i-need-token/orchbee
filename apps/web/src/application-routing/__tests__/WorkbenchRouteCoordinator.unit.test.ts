import type { ActionExecutionContext } from '@orchbee/actions';
import { describe, expect, it, vi } from 'vitest';

import {
	activeTerminalContext,
	createSnapshotRuntime,
	fixtureProjectId,
	fixtureTabId,
	fixtureWorkspaceId,
	publishSnapshot,
	snapshotContext,
	snapshotDirectory,
	snapshotProject,
	snapshotTab,
	snapshotWorkspace,
	workbenchSnapshot,
} from '../../__tests__/server-workbench-snapshot';
import { WorkbenchRouteCoordinator } from '../WorkbenchRouteCoordinator';

type WorkbenchRouteNavigation = ConstructorParameters<typeof WorkbenchRouteCoordinator>[1];

const WORKSPACE_1 = fixtureWorkspaceId(1);
const WORKSPACE_2 = fixtureWorkspaceId(2);
const TAB_1 = fixtureTabId(1);
const TAB_2 = fixtureTabId(2);
const TAB_3 = fixtureTabId(3);

/** Workspace 1 holds Tabs 1 and 2; Workspace 2, in Project 1, holds Tab 3. */
function routeSnapshot(revision: number, options: { readonly withoutTab2?: boolean } = {}) {
	return workbenchSnapshot(
		revision,
		{
			directories: [snapshotDirectory(1), snapshotDirectory(2)],
			projects: [snapshotProject(1)],
			workspaces: [snapshotWorkspace(1), snapshotWorkspace(2, { projectId: fixtureProjectId(1) })],
		},
		[
			snapshotContext(
				1,
				options.withoutTab2 === true ? [snapshotTab(1)] : [snapshotTab(1), snapshotTab(2)],
			),
			snapshotContext(2, [snapshotTab(3)]),
		],
	);
}

function createRuntime() {
	return createSnapshotRuntime(routeSnapshot(1));
}

function createActionContext(): ActionExecutionContext {
	return {
		executionId: 'route-action',
		markCommitted: vi.fn<ActionExecutionContext['markCommitted']>(),
		reportProgress: vi.fn<ActionExecutionContext['reportProgress']>(),
		scope: { id: 'test', parent: null },
		signal: new AbortController().signal,
		source: 'button',
	};
}

describe('WorkbenchRouteCoordinator', () => {
	it('reports only an accepted exact route, not the current model or a pending navigation request', () => {
		const runtime = createRuntime();
		const coordinator = new WorkbenchRouteCoordinator(runtime, vi.fn<WorkbenchRouteNavigation>());
		const target = { kind: 'workspace', workspaceId: WORKSPACE_2 } as const;
		expect(runtime.getSnapshot().activeLocation).toEqual(target);
		expect(coordinator.navigation.isActive?.(target)).toBe(false);
		coordinator.prepare({ kind: 'workspace', tabId: TAB_1, workspaceId: WORKSPACE_1 });
		coordinator.navigation.navigate(createActionContext(), target);
		expect(coordinator.navigation.isActive?.(target)).toBe(false);
		coordinator.prepare({ ...target, tabId: TAB_3 });
		expect(coordinator.navigation.isActive?.(target)).toBe(true);
		expect(coordinator.navigation.isActive?.({ ...target, workspaceId: WORKSPACE_1 })).toBe(false);
		coordinator.dispose();
		expect(coordinator.navigation.isActive?.(target)).toBe(false);
	});

	it('applies a route atomically without mirroring its own Client View writes', () => {
		const runtime = createRuntime();
		const navigate = vi.fn<WorkbenchRouteNavigation>();
		const coordinator = new WorkbenchRouteCoordinator(runtime, navigate);

		expect(
			coordinator.prepare({ kind: 'workspace', tabId: TAB_2, workspaceId: WORKSPACE_1 }),
		).toMatchObject({ kind: 'ready' });

		expect(activeTerminalContext(runtime).tabModel.getSnapshot().activeTabId).toBe(TAB_2);
		expect(activeTerminalContext(runtime).tabModel.getSnapshot().tabs).toHaveLength(2);
		expect(navigate).not.toHaveBeenCalled();
		coordinator.dispose();
	});

	it('changes the URL before applying a location-navigation target', () => {
		const runtime = createRuntime();
		const navigate = vi.fn<WorkbenchRouteNavigation>();
		const coordinator = new WorkbenchRouteCoordinator(runtime, navigate);
		coordinator.prepare({ kind: 'workspace', tabId: TAB_2, workspaceId: WORKSPACE_1 });

		expect(
			coordinator.navigation.navigate(createActionContext(), {
				kind: 'workspace',
				workspaceId: WORKSPACE_2,
			}),
		).toEqual({ kind: 'completed' });

		const location = { kind: 'workspace', tabId: TAB_3, workspaceId: WORKSPACE_2 } as const;
		expect(navigate).toHaveBeenCalledWith(location, { replace: false });
		expect(runtime.getSnapshot().activeLocation).toEqual({
			kind: 'workspace',
			workspaceId: WORKSPACE_1,
		});
		coordinator.prepare(location);
		expect(runtime.getSnapshot().activeLocation).toEqual({
			kind: 'workspace',
			workspaceId: WORKSPACE_2,
		});
		coordinator.dispose();
	});

	it('preserves a delegated multi-selection mode after the target route is observed', () => {
		const runtime = createRuntime();
		const navigate = vi.fn<WorkbenchRouteNavigation>();
		const coordinator = new WorkbenchRouteCoordinator(runtime, navigate);
		coordinator.prepare({ kind: 'workspace', tabId: TAB_1, workspaceId: WORKSPACE_1 });

		coordinator.navigation.selectTab(createActionContext(), { mode: 'extend', tabId: TAB_2 });
		expect(activeTerminalContext(runtime).tabModel.getSnapshot().activeTabId).toBe(TAB_1);
		coordinator.prepare({ kind: 'workspace', tabId: TAB_2, workspaceId: WORKSPACE_1 });

		const selection = activeTerminalContext(runtime).tabModel.getSnapshot();
		expect(selection.activeTabId).toBe(TAB_2);
		expect(selection.selectedTabIds).toEqual(new Set([TAB_1, TAB_2]));
		coordinator.dispose();
	});

	it('keeps the active Tab route when toggling a different selected Tab off', () => {
		const runtime = createRuntime();
		const navigate = vi.fn<WorkbenchRouteNavigation>();
		const coordinator = new WorkbenchRouteCoordinator(runtime, navigate);
		coordinator.prepare({ kind: 'workspace', tabId: TAB_2, workspaceId: WORKSPACE_1 });
		const tabModel = activeTerminalContext(runtime).tabModel;
		tabModel.setSelection([TAB_1, TAB_2], TAB_2);

		expect(
			coordinator.navigation.selectTab(createActionContext(), { mode: 'toggle', tabId: TAB_1 }),
		).toEqual({ kind: 'completed' });

		const selection = tabModel.getSnapshot();
		expect(selection.activeTabId).toBe(TAB_2);
		expect(selection.selectedTabIds).toEqual(new Set([TAB_2]));
		expect(navigate).not.toHaveBeenCalled();
		coordinator.dispose();
	});

	it('pushes unported active navigation and replaces an invalidated displayed target', () => {
		const runtime = createRuntime();
		const navigate = vi.fn<WorkbenchRouteNavigation>();
		const coordinator = new WorkbenchRouteCoordinator(runtime, navigate);
		coordinator.prepare({ kind: 'workspace', tabId: TAB_1, workspaceId: WORKSPACE_1 });

		activeTerminalContext(runtime).tabModel.selectTab(TAB_2);
		expect(navigate).toHaveBeenLastCalledWith(
			{ kind: 'workspace', tabId: TAB_2, workspaceId: WORKSPACE_1 },
			{ replace: false },
		);

		coordinator.prepare({ kind: 'workspace', tabId: TAB_2, workspaceId: WORKSPACE_1 });
		publishSnapshot(runtime, routeSnapshot(2, { withoutTab2: true }));
		expect(navigate).toHaveBeenLastCalledWith(
			{ kind: 'workspace', tabId: TAB_1, workspaceId: WORKSPACE_1 },
			{ replace: true },
		);
		coordinator.dispose();
	});
});
