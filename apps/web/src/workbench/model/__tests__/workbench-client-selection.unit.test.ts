import { describe, expect, it } from 'vitest';

import {
	createSnapshotRuntime,
	fixtureContextId,
	fixtureId,
	fixturePanelId,
	fixtureTabId,
	oneWorkspaceSnapshot,
	snapshotPanel,
	snapshotPresentation,
	snapshotSplit,
	snapshotTab,
} from '../../../__tests__/server-workbench-snapshot';
import {
	readWorkbenchClientSelection,
	readWorkbenchShownContentId,
	showWorkbenchClientTarget,
} from '../workbench-client-selection';

const FILE_CONTENT_ID = fixtureId(0xc01);
const TERMINAL_CONTENT_ID = snapshotPresentation(1).presentationId;

/** Panel 1 holding a terminal, and Panel 2 a file. */
function runtimeWithContents() {
	const file = {
		content: {
			contentId: FILE_CONTENT_ID,
			editor: '{"input":{"kind":"file"},"v":1}',
			kind: 'file',
			label: 'README.md',
			machine: 'local',
			path: '/repository/README.md',
		},
		kind: 'panel',
		panelId: fixturePanelId(2),
	};
	return createSnapshotRuntime(
		oneWorkspaceSnapshot(1, [
			snapshotTab(1, snapshotSplit(1, 'horizontal', snapshotPanel(1), file)),
		]),
	);
}

const contentTarget = (contentId: string) =>
	({
		contentId,
		kind: 'panel',
		panelId: fixturePanelId(2),
		tabId: fixtureTabId(1),
		terminalContextId: fixtureContextId(1),
	}) as const;

describe('content-focus targets', () => {
	it('focuses the Panel and shows the content the target names', () => {
		const runtime = runtimeWithContents();

		expect(showWorkbenchClientTarget(runtime, contentTarget(FILE_CONTENT_ID))).toEqual({
			changed: true,
			kind: 'shown',
		});
		expect(readWorkbenchShownContentId(runtime, contentTarget(FILE_CONTENT_ID))).toBe(
			FILE_CONTENT_ID,
		);
		expect(readWorkbenchClientSelection(runtime)).toMatchObject({
			panelId: fixturePanelId(2),
			tabId: fixtureTabId(1),
			terminalContextId: fixtureContextId(1),
		});

		// A terminal content is named by its main terminal.
		const terminalTarget = { ...contentTarget(TERMINAL_CONTENT_ID), panelId: fixturePanelId(1) };
		expect(showWorkbenchClientTarget(runtime, terminalTarget).kind).toBe('shown');
		expect(readWorkbenchShownContentId(runtime, terminalTarget)).toBe(TERMINAL_CONTENT_ID);
	});

	it('changes nothing for a Panel that does not hold the content', () => {
		const runtime = runtimeWithContents();
		const before = readWorkbenchClientSelection(runtime);

		expect(
			showWorkbenchClientTarget(runtime, {
				...contentTarget(FILE_CONTENT_ID),
				panelId: fixturePanelId(1),
			}),
		).toEqual({ kind: 'unavailable' });
		expect(showWorkbenchClientTarget(runtime, contentTarget(fixtureId(0xc02)))).toEqual({
			kind: 'unavailable',
		});
		expect(readWorkbenchClientSelection(runtime)).toEqual(before);
	});
});
