// @vitest-environment jsdom

import { OrchbeeI18nProvider } from '@orchbee/i18n';
import type { WorkbenchSnapshot } from '@orchbee/workbench-client-protocol';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import {
	createSnapshotRuntime,
	FIXTURE_WORKER_ID,
	fixtureId,
	fixturePanelId,
	fixtureWorkspaceId,
	oneWorkspaceSnapshot,
	publishSnapshot,
	snapshotTab,
} from '../../../__tests__/server-workbench-snapshot';
import { encodeFileContentEditor, FileOverlayRegistry, fileTabId } from '../../../file-overlay';
import { WorkbenchFloatingWindows } from '../../model/WorkbenchFloatingWindows';
import { useWorkbenchFileContents } from '../useWorkbenchFileContents';

afterEach(cleanup);

const WORKSPACE = fixtureWorkspaceId(1);
const CONTENT = fixtureId(0x5000);

const image = (path: string) => ({ kind: 'file', resource: { key: path, path } }) as const;

/** A Panel's file content, as the Session publishes it with `path` in it. */
function published(path: string, contentId = CONTENT) {
	const editor = encodeFileContentEditor(image(path));
	if (editor === null) throw new Error('A file has an editor text.');
	return {
		contentId,
		editor,
		kind: 'file',
		label: path,
		machine: FIXTURE_WORKER_ID,
		path,
	};
}

const snapshotWith = (revision: number, path: string): WorkbenchSnapshot =>
	oneWorkspaceSnapshot(revision, [
		snapshotTab(1, { content: published(path), kind: 'panel', panelId: fixturePanelId(1) }),
	]);

/** The Workspace's file contents, with the tab of the first Panel's view at each render. */
function renderContents(
	runtime: ReturnType<typeof createSnapshotRuntime>,
	registry: FileOverlayRegistry,
) {
	const floatingWindows = new WorkbenchFloatingWindows();
	const { workspaces } = runtime.getSnapshot();
	const rendered: (string | null | undefined)[] = [];
	const { result } = renderHook(
		() => {
			const contents = useWorkbenchFileContents({
				areas: true,
				changeAreas: undefined,
				closeContent: () => Promise.resolve({ kind: 'completed' }),
				floatingWindows,
				focusFiles: () => undefined,
				machineOf: () => FIXTURE_WORKER_ID,
				notifications: { notify: () => new Promise(() => undefined) },
				openFileContent: undefined,
				registry,
				retargetTabs: () => undefined,
				runtime,
				sessions: null,
				updateFileContent: () => new Promise(() => undefined),
				workspaceId: WORKSPACE,
				workspaces,
			});
			rendered.push(contents.panelViews?.[0]?.tabId);
			return contents;
		},
		{
			wrapper: ({ children }) => (
				<OrchbeeI18nProvider locale='en-US'>{children}</OrchbeeI18nProvider>
			),
		},
	);
	return { rendered, result };
}

// The view of the file before, back for one render, would take the keys from the one that has them.
it("keeps a Panel's view on its new file as the Session publishes it, before the Panel renders it", () => {
	const runtime = createSnapshotRuntime(snapshotWith(1, '/w/a.png'));
	const registry = new FileOverlayRegistry(undefined, true);
	const { rendered, result } = renderContents(runtime, registry);
	const { panelFiles } = result.current;
	const body = document.createElement('div');
	act(() => {
		panelFiles.stand(CONTENT, body, false);
		panelFiles.attach({
			body,
			content: published('/w/a.png'),
			offerTitleMenu: () => undefined,
			panelId: fixturePanelId(1),
			titleActions: null,
		});
	});
	const before = fileTabId(image('/w/a.png'), undefined);
	const next = fileTabId(image('/w/b.png'), undefined);
	expect(rendered.at(-1)).toBe(before);

	act(() => {
		const moves = [{ id: before, input: image('/w/b.png') }];
		registry.store(WORKSPACE).dispatch({ moves, type: 'tabs-retargeted' });
	});
	expect(rendered.at(-1)).toBe(next);
	rendered.length = 0;
	act(() => publishSnapshot(runtime, snapshotWith(2, '/w/b.png')));
	expect(new Set(rendered)).toEqual(new Set([next]));
});

it('shows a file whose Panel another one, maximized, covers', () => {
	const panel = (sequence: number, path: string) => ({
		content: published(path, fixtureId(0x5000 + sequence)),
		kind: 'panel',
		panelId: fixturePanelId(sequence),
	});
	const runtime = createSnapshotRuntime(
		oneWorkspaceSnapshot(1, [
			snapshotTab(1, {
				children: [
					{ node: panel(1, '/w/a.png'), slotId: fixtureId(0x6001) },
					{ node: panel(2, '/w/b.png'), slotId: fixtureId(0x6002) },
				],
				kind: 'split',
				orientation: 'horizontal',
				splitId: fixtureId(0x6000),
			}),
		]),
	);
	const store = runtime.getFocusedTerminalContext()?.panelWorkspaceStore;
	const tabId = store?.getActiveTabId();
	if (store === undefined || tabId === null || tabId === undefined) throw new Error('No Tab.');
	store.transition({ panelId: fixturePanelId(1), tabId, type: 'panel-maximization-toggled' });
	const { result } = renderContents(runtime, new FileOverlayRegistry(undefined, true));

	act(() => result.current.show(WORKSPACE, fileTabId(image('/w/b.png'), undefined)));
	expect(store.getSnapshot().tabs[0]).toMatchObject({
		focusedPanelId: fixturePanelId(2),
		maximizedPanelId: null,
	});

	// One shown while it is maximized itself stays so.
	store.transition({ panelId: fixturePanelId(2), tabId, type: 'panel-maximization-toggled' });
	act(() => result.current.show(WORKSPACE, fileTabId(image('/w/b.png'), undefined)));
	expect(store.getSnapshot().tabs[0]).toMatchObject({ maximizedPanelId: fixturePanelId(2) });
});
