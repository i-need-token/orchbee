import { ActionRuntime, createTypedActionRuntime, type ActionConfirmation } from '@orchbee/actions';
import { describe, expect, it, vi } from 'vitest';

import { inertWorkbenchAuthority } from '../../../__tests__/inertWorkbenchAuthority';
import {
	createSnapshotRuntime,
	fixtureContextId,
	fixturePanelId,
	fixturePresentationId,
	fixtureTabId,
	oneWorkspaceSnapshot,
	snapshotPanel,
	snapshotPresentation,
	snapshotTab,
} from '../../../__tests__/server-workbench-snapshot';
import type { WorkbenchAuthority } from '../../types/workbench-authority';
import { registerWorkbenchPanelTargetCloseAction } from '../registerWorkbenchPanelTargetCloseAction';
import { WORKBENCH_ACTION_IDS, type WorkbenchActionCatalog } from '../workbench-action-ids';

const PANEL = {
	panelId: fixturePanelId(1),
	tabId: fixtureTabId(1),
	terminalContextId: fixtureContextId(1),
};

function createHarness(close: WorkbenchAuthority['close']) {
	const asked: ActionConfirmation[] = [];
	const runtime = new ActionRuntime({
		confirm: (confirmation) => {
			asked.push(confirmation);
			return true;
		},
	});
	const scope = runtime.createScope('workbench');
	// One Panel: a main terminal and two child terminals.
	const projectWorkspaceRuntime = createSnapshotRuntime(
		oneWorkspaceSnapshot(1, [
			snapshotTab(
				1,
				snapshotPanel(1, snapshotPresentation(1), [
					snapshotPresentation(2, { customLabel: 'Build' }),
					snapshotPresentation(3),
				]),
			),
		]),
	);
	registerWorkbenchPanelTargetCloseAction({
		authority: inertWorkbenchAuthority({
			childTerminalActions: true,
			close,
			watchClose: () => () => undefined,
		}),
		closeQuestionOption: () => undefined,
		projectWorkspaceRuntime,
		scope,
		typedRuntime: createTypedActionRuntime<WorkbenchActionCatalog>(runtime),
	});
	return {
		asked,
		execute: (actionId: string, input: unknown) =>
			runtime.execute(actionId, input, { scope, source: 'context-menu' }).completion,
		resolve: (actionId: string, input: unknown) =>
			runtime.resolveAction(actionId, input, { scope, source: 'context-menu' }),
	};
}

describe('closeChildTerminalTarget', () => {
	it('closes only the named child terminal when it runs nothing', async () => {
		const close = vi.fn<WorkbenchAuthority['close']>(async () => ({ kind: 'completed' }));
		const { asked, execute } = createHarness(close);

		await expect(
			execute(WORKBENCH_ACTION_IDS.closeChildTerminalTarget, {
				...PANEL,
				presentationId: fixturePresentationId(2),
			}),
		).resolves.toEqual({ kind: 'completed' });
		expect(close.mock.calls.map(([, closure]) => closure)).toEqual([
			{ ...PANEL, presentationId: fixturePresentationId(2), type: 'panel-close-if-idle' },
		]);
		expect(asked).toEqual([]);
	});

	it('asks with the child terminal named and counted alone before closing it', async () => {
		const close = vi.fn<WorkbenchAuthority['close']>(async (_context, closure) =>
			closure.type === 'panel-close-if-idle'
				? { code: 'confirmation-required', kind: 'blocked' }
				: { kind: 'completed' },
		);
		const { asked, execute } = createHarness(close);

		await expect(
			execute(WORKBENCH_ACTION_IDS.closeChildTerminalTarget, {
				...PANEL,
				presentationId: fixturePresentationId(2),
			}),
		).resolves.toEqual({ kind: 'unchanged' });
		await vi.waitFor(() => expect(close).toHaveBeenCalledTimes(2));
		expect(close.mock.calls[1]?.[1]).toEqual({
			...PANEL,
			presentationId: fixturePresentationId(2),
			type: 'panel-close',
		});
		expect(asked).toHaveLength(1);
		expect(asked[0]?.title).toMatchObject({ values: { name: 'Build' } });
		const description = asked[0]?.description;
		expect(description !== undefined && 'values' in description && description.values).toEqual(
			expect.objectContaining({ ended: 0, running: 1 }),
		);
	});

	it('is unavailable for the main terminal and for a child the Panel no longer holds', () => {
		const { resolve } = createHarness(async () => ({ kind: 'completed' }));
		for (const presentationId of [fixturePresentationId(1), fixturePresentationId(9)]) {
			expect(
				resolve(WORKBENCH_ACTION_IDS.closeChildTerminalTarget, { ...PANEL, presentationId })
					?.availability,
			).toEqual(expect.objectContaining({ kind: 'disabled' }));
		}
		expect(
			resolve(WORKBENCH_ACTION_IDS.closeChildTerminalTarget, {
				...PANEL,
				presentationId: fixturePresentationId(3),
			})?.availability,
		).toEqual(expect.objectContaining({ kind: 'enabled' }));
	});
});
