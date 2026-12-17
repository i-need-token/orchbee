import { describe, expect, it } from 'vitest';

import {
	createSnapshotRuntime,
	fixtureContextId,
	fixturePanelId,
	fixtureTabId,
	fixtureWorkspaceId,
	oneWorkspaceSnapshot,
	snapshotPanel,
	snapshotPresentation,
	snapshotSplit,
	snapshotTab,
} from '../../../__tests__/server-workbench-snapshot';
import { readWorkbenchClientSelection, showWorkbenchClientTarget } from '../../../workbench';
import { readServerWorkspaceView } from '../readServerWorkspaceView';

describe('a Workspace view read', () => {
	it('answers what the window shows in the protocol’s terms, and unknown what no Workbench tells', () => {
		const runtime = createSnapshotRuntime(
			oneWorkspaceSnapshot(3, [
				snapshotTab(1, snapshotSplit(1, 'horizontal', snapshotPanel(1), snapshotPanel(2))),
			]),
		);
		showWorkbenchClientTarget(runtime, {
			kind: 'panel',
			panelId: fixturePanelId(2),
			tabId: fixtureTabId(1),
			terminalContextId: fixtureContextId(1),
		});
		const view = {
			phase: 'ready',
			selection: readWorkbenchClientSelection(runtime) ?? null,
			workbenchRevision: '3',
		} as const;
		const terminals = [1, 2].map((sequence) => ({
			holdsInput: null,
			panelId: fixturePanelId(sequence),
			presentationId: snapshotPresentation(sequence).presentationId,
		}));

		expect(readServerWorkspaceView(runtime, fixtureWorkspaceId(1), view)).toMatchObject({
			areas: [
				{
					focusedPanelId: fixturePanelId(2),
					maximized: null,
					shownTabId: fixtureTabId(1),
					terminals,
					visibility: 'unknown',
				},
			],
			fileBar: { visibility: 'unknown' },
			focus: { kind: 'area', terminalContextId: fixtureContextId(1) },
			peek: { state: 'unknown' },
			shown: true,
			window: null,
		});

		const stop = runtime.bindWindowView(() => ({
			fileBar: { focused: false, view: 'search', visibility: 'visible' },
			floating: new Map(),
			hiddenAreas: new Set(),
			maximizedArea: fixtureContextId(1),
			overArea: null,
			peek: false,
			size: { height: 800, width: 1200 },
		}));
		expect(readServerWorkspaceView(runtime, fixtureWorkspaceId(1), view)).toMatchObject({
			areas: [{ maximized: true, visibility: 'visible' }],
			fileBar: {
				followsPresentationId: snapshotPresentation(2).presentationId,
				view: 'search',
				visibility: 'visible',
			},
			window: { height: 800, unit: 'pixel', width: 1200 },
		});
		stop();
		expect(readServerWorkspaceView(runtime, fixtureWorkspaceId(9), view)).toBeNull();
	});
});
