import { describe, expect, it } from 'vitest';

import {
	FIXTURE_INTL,
	activeTerminalContext,
	createSnapshotRuntime,
	fixturePresentationId,
	oneWorkspaceSnapshot,
	snapshotPanel,
	snapshotPresentation,
	snapshotTab,
} from '../../../__tests__/server-workbench-snapshot';
import { projectWorkbenchAgentNotification } from '../projectWorkbenchAgentNotification';

const TITLE = 'Find why the cart total is off by a cent';

/** What a window holding one Tab, named after the terminal its Agent runs in, says of that Agent. */
function notifyFrom(presentation: Record<string, unknown>) {
	const runtime = createSnapshotRuntime(
		oneWorkspaceSnapshot(1, [
			snapshotTab(1, snapshotPanel(1, snapshotPresentation(1, presentation)), {
				automaticLabel: true,
			}),
		]),
	);
	const projected = projectWorkbenchAgentNotification({
		candidate: {
			kind: 'request',
			observation: { agent: 'claude', binding: 'binding', sequence: 1n, state: 'blocked' },
			presentationId: fixturePresentationId(1),
		},
		intl: FIXTURE_INTL,
		navigateAgent: () => undefined,
		runtime,
		session: null,
	});
	if (projected === null) throw new Error('Expected a notification about the held terminal.');
	const tabs = activeTerminalContext(runtime).tabModel.getSnapshot().tabs;
	return { notification: projected.notification, tabTitles: tabs.map(({ title }) => title) };
}

describe('projectWorkbenchAgentNotification', () => {
	// The title of an Agent's conversation names its Tab on screen, yet never reaches a notification.
	it('names the Tab as it would without the title of the Agent’s conversation', () => {
		const untitled = notifyFrom({ launchProgram: 'claude.exe' });
		const titled = notifyFrom({ conversationTitle: TITLE, launchProgram: 'claude.exe' });

		expect(titled.tabTitles).toEqual([TITLE]);
		expect(titled.notification.body).toBe(untitled.notification.body);
		expect(titled.notification.title).toBe(untitled.notification.title);
		expect(JSON.stringify(titled.notification)).not.toContain(TITLE);
	});
});
