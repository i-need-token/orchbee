// @vitest-environment jsdom

import { act, cleanup, renderHook } from '@testing-library/react';
import {
	ActionRuntime,
	createTypedActionRuntime,
	defineAction,
	noActionInput,
	type ActionResult,
	type ActionSignature,
} from '@orchbee/actions';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { WorkbenchActionCatalog } from '../../../../actions/workbench-action-ids';
import type {
	WorkbenchProjectFolderAcquisition,
	WorkbenchProjectFolderAcquisitionResult,
} from '../../../../types/workbench-project-folder-acquisition';
import { useProjectFolderAcquisition } from '../useProjectFolderAcquisition';
import { useWorkbenchProjectCreation } from '../useWorkbenchProjectCreation';

afterEach(cleanup);

it.each([true, false])(
	'opens a folder in its captured Project through folder selection or path entry: %s',
	async (native) => {
		const runtime = new ActionRuntime();
		const scope = runtime.createScope('workspace-directory');
		const typedRuntime = createTypedActionRuntime<WorkbenchActionCatalog>(runtime);
		const openFolder = vi.fn<Parameters<typeof useWorkbenchProjectCreation>[0]['openFolder']>(() =>
			testAction<void>({ kind: 'completed' }).execute(),
		);
		const rendered = renderHook(() =>
			useWorkbenchProjectCreation({
				acquisition: native
					? { selectExistingFolder: () => Promise.resolve({ kind: 'selected', path: '/chosen' }) }
					: undefined,
				listedProjectId: () => null,
				onDirectoryRefusalShown: () => {},
				openFolder,
				scope,
				typedRuntime,
			}),
		);
		await act(async () =>
			rendered.result.current.requestWorkspaceDirectory(
				'addressed-project',
				'New Workspace in directory',
			),
		);
		expect(rendered.result.current.pathForm?.title).toBe(
			native ? undefined : 'New Workspace in directory',
		);
		if (!native) {
			act(() => rendered.result.current.pathForm?.submit('/chosen'));
		}
		expect(openFolder).toHaveBeenCalledExactlyOnceWith({ path: '/chosen' }, 'addressed-project');
		expect(rendered.result.current.pathForm).toBeNull();
	},
);

function testAction<Output>(result: ActionResult<Output> | Promise<ActionResult<Output>>) {
	const runtime = new ActionRuntime();
	const typed = createTypedActionRuntime<{ test: ActionSignature<void, Output> }>(runtime);
	const scope = runtime.createScope('test');
	const handler = vi.fn<() => ActionResult<Output> | Promise<ActionResult<Output>>>(() => result);
	const registration = typed.register(
		scope,
		defineAction({
			category: { id: 'test', title: { id: 'test.category' } },
			execution: { concurrency: 'serialize', concurrencyKey: () => 'same', mode: 'foreground' },
			getAvailability: () => ({ kind: 'enabled' }),
			handler: { execute: handler },
			id: 'test',
			input: noActionInput,
			title: { id: 'test.title' },
		}),
	);
	return {
		dispose: () => {
			registration.dispose();
			runtime.dispose();
		},
		execute: () => typed.execute('test', undefined, { scope, source: 'button' }),
		handler,
	};
}

describe('useProjectFolderAcquisition', () => {
	it('commits a selected Folder once and suppresses overlapping requests', async () => {
		let settle: ((result: WorkbenchProjectFolderAcquisitionResult) => void) | undefined;
		const acquisition: WorkbenchProjectFolderAcquisition = {
			selectExistingFolder: vi.fn<() => Promise<WorkbenchProjectFolderAcquisitionResult>>(
				() =>
					new Promise<WorkbenchProjectFolderAcquisitionResult>((resolve) => {
						settle = resolve;
					}),
			),
		};
		const createProject = vi.fn<(path: string) => void>();
		const rendered = renderHook(() => useProjectFolderAcquisition({ acquisition, createProject }));

		act(() => {
			rendered.result.current.requestCreateProject();
			rendered.result.current.requestCreateProject();
		});
		expect(acquisition.selectExistingFolder).toHaveBeenCalledOnce();
		expect(rendered.result.current.selecting).toBe(true);
		await act(async () => {
			settle?.({ kind: 'selected', path: '/workspace/orchbee' });
			await Promise.resolve();
		});

		expect(createProject).toHaveBeenCalledWith('/workspace/orchbee');
		expect(rendered.result.current.selecting).toBe(false);
	});

	it('ignores a selection that settles after unmount', async () => {
		let settle: ((result: WorkbenchProjectFolderAcquisitionResult) => void) | undefined;
		const acquisition: WorkbenchProjectFolderAcquisition = {
			selectExistingFolder: () =>
				new Promise<WorkbenchProjectFolderAcquisitionResult>((resolve) => {
					settle = resolve;
				}),
		};
		const createProject = vi.fn<(path: string) => void>();
		const rendered = renderHook(() => useProjectFolderAcquisition({ acquisition, createProject }));

		act(() => rendered.result.current.requestCreateProject());
		rendered.unmount();
		settle?.({ kind: 'selected', path: '/workspace/late' });
		await Promise.resolve();
		expect(createProject).not.toHaveBeenCalled();
	});
});
