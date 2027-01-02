import { ActionRuntime, createTypedActionRuntime } from '@orchbee/actions';
import { expect, it, vi } from 'vitest';

import {
	createSnapshotRuntime,
	fixtureWorkspaceId,
	snapshotContext,
	snapshotDirectory,
	snapshotProject,
	snapshotTab,
	snapshotWorkspace,
	workbenchSnapshot,
} from '../../../__tests__/server-workbench-snapshot';
import type { WorkbenchWorktreeDefaultsKeeper } from '../../model/createWorkbenchWorktreeDefaultsKeeper';
import type { WorkbenchWorktreeOutcome } from '../../types/workbench-worktrees';
import { registerWorkbenchWorktreeActions } from '../registerWorkbenchWorktreeActions';
import { WORKBENCH_ACTION_IDS, type WorkbenchActionCatalog } from '../workbench-action-ids';

const workspaceId = fixtureWorkspaceId(1);
const unused = () => Promise.reject(new Error('The test did not expect this call.'));

// A mistyped base kept at once would stop every later creation in its repository.
it.each<{ readonly kept: number; readonly outcome: WorkbenchWorktreeOutcome }>([
	{ kept: 1, outcome: { kind: 'opened', workspaceId } },
	{ kept: 0, outcome: { cause: 'git-failed', kind: 'failed', resumable: null } },
	{ kept: 0, outcome: { kind: 'unknown', operationId: 'operation' } },
])('keeps what the form asked for only after a worktree opened: $outcome.kind', async (given) => {
	const defaults = [{ base: 'release', repository: '/srv/app' }];
	const keepWorktreeDefaults = vi.fn<WorkbenchWorktreeDefaultsKeeper>();
	const actionRuntime = new ActionRuntime({ confirm: () => true });
	const scope = actionRuntime.createScope('workbench');
	registerWorkbenchWorktreeActions({
		beginWorkspaceActivation: () => () => undefined,
		goToWorkspace: () => undefined,
		keepWorktreeDefaults,
		projectWorkspaceRuntime: createSnapshotRuntime(
			workbenchSnapshot(
				1,
				{
					directories: [snapshotDirectory(1)],
					projects: [snapshotProject(1, 'orchbee')],
					workspaces: [snapshotWorkspace(1, { label: 'Primary' })],
				},
				[snapshotContext(1, [snapshotTab(1)])],
			),
		),
		requestWorktreeForm: () =>
			Promise.resolve({
				defaults,
				draft: {
					added: [],
					bases: new Map([['/srv/app/.git', 'release']]),
					keepsDefaults: true,
					name: 'x',
					path: '',
					ticks: new Map(),
				},
				opening: {
					branch: 'x',
					kind: 'create',
					repositories: [{ base: 'release', directory: '/srv/app', root: '/srv/app' }],
					together: false,
				},
			}),
		requestWorktreeRemoval: unused,
		scope,
		typedRuntime: createTypedActionRuntime<WorkbenchActionCatalog>(actionRuntime),
		worktrees: {
			branches: unused,
			discover: () =>
				Promise.resolve({ kind: 'failed', reason: 'unavailable', stoppedRemoval: null }),
			known: () => null,
			leftBy: () => unused,
			removalFacts: unused,
			repositoriesIn: unused,
			run: () => Promise.resolve(given.outcome),
		},
	});
	await actionRuntime.execute(
		WORKBENCH_ACTION_IDS.createWorktree,
		{ workspaceId },
		{ scope, source: 'programmatic' },
	).completion;
	expect(keepWorktreeDefaults.mock.calls).toEqual(given.kept === 1 ? [[defaults]] : []);
});
