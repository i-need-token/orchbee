import { describe, expect, it } from 'vitest';
import { terminalPresentationId } from '@orchbee/workbench-client-protocol';

import {
	fixtureContextId,
	fixturePanelId,
	fixturePresentationId,
	fixtureTabId,
	fixtureWorkspaceId,
	snapshotContext,
	snapshotDirectory,
	snapshotLayout,
	snapshotPanel,
	snapshotPresentation,
	snapshotPublication,
	snapshotSplit,
	snapshotTab,
	snapshotWorkspace,
	workbenchSnapshot,
} from '../../../__tests__/server-workbench-snapshot';
import {
	resolveActiveTerminalPresentationId,
	WorkbenchProjectWorkspaceRuntime,
} from '../../../workbench';
import { createReopenedWorkbenchView, readSessionView } from '../workbench-session-view';

const childPresentationId = terminalPresentationId(fixturePresentationId(6));

/**
 * Workspace 2 has the docked Areas 2 and 3 and the floating Area 4. Tab 3 of Area 3 splits Panels 4
 * and 5, and Panel 5 holds the child terminal 6; Workspace 1 has Area 1.
 */
const publication = snapshotPublication(
	workbenchSnapshot(
		1,
		{
			directories: [snapshotDirectory(1), snapshotDirectory(2)],
			workspaces: [
				snapshotWorkspace(1),
				snapshotWorkspace(2, { layout: snapshotLayout([2, 3], 4) }),
			],
		},
		[
			snapshotContext(1, [snapshotTab(1, snapshotPanel(1))]),
			snapshotContext(2, [snapshotTab(2, snapshotPanel(2))]),
			snapshotContext(3, [
				snapshotTab(4, snapshotPanel(3)),
				snapshotTab(
					3,
					snapshotSplit(
						1,
						'horizontal',
						snapshotPanel(4),
						snapshotPanel(5, snapshotPresentation(5), [snapshotPresentation(6)]),
					),
				),
			]),
			snapshotContext(4, [snapshotTab(5, snapshotPanel(7)), snapshotTab(6, snapshotPanel(8))]),
		],
	),
);

type Reopened = ReturnType<typeof createReopenedWorkbenchView>;

function open(
	{ clientView, focusedAreas }: Reopened = createReopenedWorkbenchView(publication, null, null),
): WorkbenchProjectWorkspaceRuntime {
	return new WorkbenchProjectWorkspaceRuntime({
		initialClientView: clientView,
		initialFocusedAreas: focusedAreas,
		initialPublication: publication,
	});
}

describe('Workbench Session view', () => {
	it('reopens a window where it was left, in the Areas of Tabs that had its keys', () => {
		const left = open();
		left.transition({ type: 'workspace-activated', workspaceId: fixtureWorkspaceId(2) });
		const area = left.getTerminalContext(fixtureContextId(3));
		area?.tabModel.selectTab(fixtureTabId(3));
		area?.panelWorkspaceStore.transition({
			panelId: fixturePanelId(5),
			tabId: fixtureTabId(3),
			type: 'panel-focused',
		});
		left.focusArea(fixtureContextId(3));
		left.getTerminalContext(fixtureContextId(4))?.tabModel.selectTab(fixtureTabId(6));
		left.focusArea(fixtureContextId(4));

		const reopened = open(createReopenedWorkbenchView(publication, readSessionView(left), null));
		expect(readSessionView(reopened)).toEqual(readSessionView(left));
		expect(reopened.getFocusedArea()).toBe(fixtureContextId(4));
		reopened.leaveArea(fixtureContextId(4));
		expect(resolveActiveTerminalPresentationId(reopened)).toBe(fixturePresentationId(5));
	});

	it('opens at the terminal of a place, in whichever Area holds it, over what was left', () => {
		const left = readSessionView(open());
		const reopened = open(
			createReopenedWorkbenchView(publication, left, {
				kind: 'terminal',
				presentationId: childPresentationId,
			}),
		);
		expect(readSessionView(reopened)).toMatchObject({ workspaceId: fixtureWorkspaceId(2) });
		expect(reopened.getFocusedArea()).toBe(fixtureContextId(3));
		expect(resolveActiveTerminalPresentationId(reopened)).toBe(childPresentationId);

		const workspace = open(
			createReopenedWorkbenchView(publication, left, {
				kind: 'workspace',
				workspaceId: fixtureWorkspaceId(2),
			}),
		);
		expect(readSessionView(workspace)).toEqual({ ...left, workspaceId: fixtureWorkspaceId(2) });
	});

	it('opens as a new window does where nothing it kept is still there', () => {
		const gone = createReopenedWorkbenchView(
			publication,
			{
				areas: [
					{ panelId: 'gone', tabId: 'gone', terminalContextId: fixtureContextId(3) },
					{ panelId: 'gone', tabId: 'gone', terminalContextId: 'gone' },
				],
				focusedAreas: ['gone'],
				workspaceId: 'gone',
			},
			{ kind: 'terminal', presentationId: terminalPresentationId(fixturePresentationId(9)) },
		);
		expect(readSessionView(open(gone))).toEqual(readSessionView(open()));
	});
});
