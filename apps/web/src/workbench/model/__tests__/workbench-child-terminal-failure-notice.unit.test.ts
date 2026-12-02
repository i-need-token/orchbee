import { workbenchMessages } from '@orchbee/i18n';
import { describe, expect, it } from 'vitest';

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
import {
	readWorkbenchCloseSubject,
	workbenchChildTerminalFailureNotice,
	workbenchCloseResultNotice,
} from '../workbench-authority-notice';

describe('workbenchChildTerminalFailureNotice', () => {
	it('says the Panel is full for the local check and for the Server refusal', () => {
		for (const code of ['panel-full', 'resource-limit']) {
			expect(workbenchChildTerminalFailureNotice({ code, kind: 'blocked' })).toMatchObject({
				descriptor: workbenchMessages.childTerminalNotCreatedFull,
			});
		}
	});
});

describe('closing one child terminal', () => {
	const child = { kind: 'child', label: 'Build' } as const;

	it("reads a child close of a Tab's only Panel as the child, not the Tab", () => {
		const runtime = createSnapshotRuntime(
			oneWorkspaceSnapshot(1, [
				snapshotTab(
					1,
					snapshotPanel(1, snapshotPresentation(1), [
						snapshotPresentation(2, { customLabel: 'Build' }),
					]),
				),
			]),
		);
		expect(
			readWorkbenchCloseSubject(
				{
					panelId: fixturePanelId(1),
					presentationId: fixturePresentationId(2),
					tabId: fixtureTabId(1),
					terminalContextId: fixtureContextId(1),
					type: 'panel-close',
				},
				runtime,
			),
		).toEqual(child);
	});

	it('says to close it again when another terminal in its Panel is still closing', () => {
		expect(
			workbenchCloseResultNotice(child, { code: 'terminal-busy', kind: 'blocked' }),
		).toMatchObject({
			descriptor: workbenchMessages.panelChildTerminalCloseBusy,
			values: { name: 'Build' },
		});
	});

	it('names the child, not its Tab, when its close failed', () => {
		expect(
			workbenchCloseResultNotice(child, { failure: { code: 'cleanup-blocked' }, kind: 'failed' }),
		).toMatchObject({ values: { label: 'Build' } });
	});
});
