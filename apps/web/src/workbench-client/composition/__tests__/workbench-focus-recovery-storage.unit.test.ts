import { describe, expect, it } from 'vitest';
import { terminalPresentationId } from '@orchbee/workbench-client-protocol';

import {
	activeTerminalContext,
	createSnapshotRuntime,
	fixturePanelId,
	fixturePresentationId,
	fixtureTabId,
	oneWorkspaceSnapshot,
	snapshotPanel,
	snapshotPresentation,
	snapshotPublication,
	snapshotSplit,
	snapshotTab,
} from '../../../__tests__/server-workbench-snapshot';
import {
	createDefaultWorkbenchClientView,
	resolveActiveTerminalPresentationId,
} from '../../../workbench';
import {
	createAreaTabsWorkbenchClientView,
	createFocusRecoveredWorkbenchClientView,
	readWorkbenchAreaTabs,
	readWorkbenchFocusRecovery,
	writeWorkbenchAreaTabs,
	writeWorkbenchFocusRecovery,
	type WorkbenchFocusRecoveryStorage,
} from '../workbench-focus-recovery-storage';

const SESSION = 'work';
const splitPresentationId = terminalPresentationId(fixturePresentationId(2));
const otherTabPresentationId = terminalPresentationId(fixturePresentationId(3));
const childPresentationId = terminalPresentationId(fixturePresentationId(4));

/** Tab 1 splits Panels 1 and 2, and Panel 2 holds child Presentation 4; Tab 2 holds Panel 3. */
const snapshot = oneWorkspaceSnapshot(1, [
	snapshotTab(
		1,
		snapshotSplit(
			1,
			'horizontal',
			snapshotPanel(1),
			snapshotPanel(2, snapshotPresentation(2), [snapshotPresentation(4)]),
		),
	),
	snapshotTab(2, snapshotPanel(3)),
]);
const publication = snapshotPublication(snapshot);

describe('Workbench focus recovery storage', () => {
	it('keeps one terminal for each Session, whatever its letter case', () => {
		const { storage } = createMemoryStorage();
		expect(readWorkbenchFocusRecovery(storage, SESSION)).toBeNull();
		expect(writeWorkbenchFocusRecovery(storage, SESSION, splitPresentationId)).toBe(true);
		expect(writeWorkbenchFocusRecovery(storage, 'default', otherTabPresentationId)).toBe(true);
		expect(readWorkbenchFocusRecovery(storage, 'WORK')).toBe(splitPresentationId);
		expect(readWorkbenchFocusRecovery(storage, 'default')).toBe(otherTabPresentationId);

		expect(writeWorkbenchFocusRecovery(storage, 'Work', null)).toBe(true);
		expect(readWorkbenchFocusRecovery(storage, SESSION)).toBeNull();
		expect(readWorkbenchFocusRecovery(storage, 'default')).toBe(otherTabPresentationId);
	});

	it('keeps the most recently written Sessions within the bound its reader accepts', () => {
		const { storage } = createMemoryStorage();
		for (let index = 0; index < 100; index += 1) {
			writeWorkbenchFocusRecovery(storage, `session-${index}`, splitPresentationId);
		}
		expect(readWorkbenchFocusRecovery(storage, 'session-99')).toBe(splitPresentationId);
		expect(readWorkbenchFocusRecovery(storage, 'session-0')).toBeNull();
	});

	it('reads none from malformed or unavailable storage and isolates a refused write', () => {
		const { storage, values } = createMemoryStorage();
		writeWorkbenchFocusRecovery(storage, SESSION, splitPresentationId);
		for (const value of [
			'{',
			JSON.stringify({
				sessions: [{ name: SESSION, presentationId: splitPresentationId, terminalId: 'forbidden' }],
			}),
		]) {
			for (const key of values.keys()) values.set(key, value);
			expect(readWorkbenchFocusRecovery(storage, SESSION)).toBeNull();
		}
		expect(
			readWorkbenchFocusRecovery(
				{
					...storage,
					getItem: () => {
						throw new Error('blocked');
					},
				},
				SESSION,
			),
		).toBeNull();
		expect(
			writeWorkbenchFocusRecovery(
				{
					...storage,
					setItem: () => {
						throw new Error('quota');
					},
				},
				SESSION,
				otherTabPresentationId,
			),
		).toBe(false);
	});

	it('restores the exact Workspace, Tab, Panel and child for a surviving presentation', () => {
		const defaultView = createDefaultWorkbenchClientView(publication);
		const recoveredPrimary = createFocusRecoveredWorkbenchClientView(
			publication,
			splitPresentationId,
		);
		const recoveredChild = createFocusRecoveredWorkbenchClientView(
			publication,
			childPresentationId,
		);
		const recoveredOtherTab = createFocusRecoveredWorkbenchClientView(
			publication,
			otherTabPresentationId,
		);

		expect(recoveredPrimary?.terminalContexts[0]?.panelWorkspace.tabs[0]).toMatchObject({
			focusedPanelId: fixturePanelId(2),
			panels: [
				{ activeChildPresentationId: null, panelId: fixturePanelId(1) },
				{ activeChildPresentationId: null, panelId: fixturePanelId(2) },
			],
		});
		expect(recoveredChild?.terminalContexts[0]?.panelWorkspace.tabs[0]).toMatchObject({
			focusedPanelId: fixturePanelId(2),
			panels: [
				{ activeChildPresentationId: null, panelId: fixturePanelId(1) },
				{ activeChildPresentationId: childPresentationId, panelId: fixturePanelId(2) },
			],
		});
		expect(recoveredOtherTab?.terminalContexts[0]?.tabCollection).toMatchObject({
			activeTabId: fixtureTabId(2),
			selectedTabIds: [fixtureTabId(2)],
			selectionAnchorId: fixtureTabId(2),
		});
		expect(recoveredOtherTab?.terminalContexts[0]?.panelWorkspace.tabs[1]?.focusedPanelId).toBe(
			fixturePanelId(3),
		);
		expect(recoveredPrimary?.activeLocation).toEqual(defaultView.activeLocation);
	});

	it('shows each Area at the Tab it last showed, and at its first once that Tab is gone', () => {
		const { storage, values } = createMemoryStorage();
		const terminalContextId = publication.terminalContexts[0]?.terminalContextId ?? '';
		const shownTab = (areas: ReturnType<typeof readWorkbenchAreaTabs>): string | null | undefined =>
			createAreaTabsWorkbenchClientView(publication, areas).terminalContexts[0]?.tabCollection
				.activeTabId;
		expect(shownTab(readWorkbenchAreaTabs(storage, SESSION))).toBe(fixtureTabId(1));

		writeWorkbenchAreaTabs(storage, 'Work', [{ tabId: fixtureTabId(2), terminalContextId }]);
		writeWorkbenchAreaTabs(storage, 'default', []);
		const remembered = readWorkbenchAreaTabs(storage, SESSION);
		expect(shownTab(remembered)).toBe(fixtureTabId(2));
		expect(shownTab([{ tabId: fixtureTabId(9), terminalContextId }])).toBe(fixtureTabId(1));
		expect(
			createFocusRecoveredWorkbenchClientView(
				publication,
				splitPresentationId,
				createAreaTabsWorkbenchClientView(publication, remembered),
			)?.terminalContexts[0]?.tabCollection.activeTabId,
		).toBe(fixtureTabId(1));

		for (const key of values.keys()) values.set(key, '{"sessions":[{"name":"work"}]}');
		expect(readWorkbenchAreaTabs(storage, SESSION)).toEqual([]);
	});

	it('ignores a stale presentation, and a recovered window shows the stored one again', () => {
		expect(
			createFocusRecoveredWorkbenchClientView(
				publication,
				terminalPresentationId(fixturePresentationId(9)),
			),
		).toBeUndefined();
		expect(createFocusRecoveredWorkbenchClientView(publication, null)).toBeUndefined();

		const runtime = createSnapshotRuntime(snapshot, {
			clientView: createFocusRecoveredWorkbenchClientView(publication, childPresentationId),
		});
		expect(resolveActiveTerminalPresentationId(runtime)).toBe(childPresentationId);

		activeTerminalContext(runtime).tabModel.selectTab(fixtureTabId(2));
		expect(resolveActiveTerminalPresentationId(runtime)).toBe(otherTabPresentationId);
	});
});

function createMemoryStorage(): {
	readonly storage: WorkbenchFocusRecoveryStorage;
	readonly values: Map<string, string>;
} {
	const values = new Map<string, string>();
	return {
		storage: {
			getItem: (key) => values.get(key) ?? null,
			setItem: (key, value) => values.set(key, value),
		},
		values,
	};
}
