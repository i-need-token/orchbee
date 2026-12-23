// @vitest-environment jsdom

import { ActionRuntime } from '@orchbee/actions';
import { OrchbeeI18nProvider } from '@orchbee/i18n';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createRef, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_FILE_OVERLAY_DIFF_VIEW, type FileTab } from '../../../../model';
import {
	dispatchFileOverlayEvent,
	FileOverlayRegistry,
	type FileTabContentPort,
} from '../../../../workspace-stores';
import type {
	FileOverlayBreadcrumbs,
	FileOverlayCommands,
	FileOverlayEditorHost,
	FileOverlayFrameLayout,
	FileOverlayHandle,
} from '../../../file-overlay-contract';
import { FileOverlayCloseDialog } from '../components/file-overlay-close-dialog/FileOverlayCloseDialog';
import { FileOverlayFrame } from '../components/file-overlay-frame/FileOverlayFrame';
import {
	createFileOverlayTextEditorSlot,
	FileOverlayHostStoreProvider,
} from '../contexts/file-overlay-host-store';
import { useFileOverlayFocusRequest } from '../hooks/useFileOverlayFocusRequest';

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

const NO_COMMANDS: FileOverlayCommands = {
	closeOtherTabs: () => undefined,
	closeOverlay: () => undefined,
	closeTab: () => undefined,
	closeTabWithSelected: () => undefined,
	keepTab: () => undefined,
	moveTabs: () => undefined,
	newUntitledFile: () => undefined,
	revealTab: () => undefined,
	rowMenu: () => [],
	saveTab: () => Promise.resolve(false),
	selectTab: () => undefined,
	tabMenu: () => [],
	titleActions: () => ({ buttons: [], more: [] }),
	toggleFull: () => undefined,
	unpinTab: () => undefined,
};

const actionRuntime = new ActionRuntime();
const NO_BREADCRUMBS: FileOverlayBreadcrumbs = {
	enabled: false,
	openFile: () => undefined,
	openFolders: () => Promise.resolve({ error: { code: 'unavailable' }, kind: 'error' }),
};
const NO_EDITOR: FileOverlayEditorHost = {
	actionRuntime,
	actionScope: actionRuntime.createScope('workbench'),
	hasTextFieldFocus: () => false,
	inFocusRegion: () => false,
	inform: () => undefined,
	markdownLinks: {
		follow: () => Promise.resolve(null),
		locate: () => Promise.resolve(null),
		openAddress: () => undefined,
		revealFolder: () => undefined,
	},
	quickInput: {
		input: () => Promise.resolve({ kind: 'cancelled' }),
		pick: () => Promise.resolve({ kind: 'cancelled' }),
	},
	reportActionOutcome: () => undefined,
	searchActions: () => undefined,
	searchActionsShortcut: undefined,
	shortcutLabelForAction: () => undefined,
	undoReplace: () => false,
};

/** Where the frame lies: over a terminal area of its own, with its elements in the document. */
function frameLayout(): FileOverlayFrameLayout {
	const element = (): HTMLElement => document.body.appendChild(document.createElement('div'));
	return {
		kind: 'frame',
		movePip: () => undefined,
		openInsets: null,
		pipPosition: null,
		pipSize: null,
		regions: {
			arrangement: '',
			fileBar: null,
			root: { current: element() },
			terminalArea: element(),
		},
		resizeOpen: () => undefined,
		resizePip: () => undefined,
		scrimDrop: null,
		underFileBar: false,
	};
}

/** The overlay with a tab for each path, those in `unsaved` with unsaved edits, and its save question. */
function renderOverlay(paths: readonly string[], unsaved: readonly string[]) {
	class TestResizeObserver {
		public disconnect(): void {}
		public observe(_target: Element): void {}
		public unobserve(_target: Element): void {}
	}
	vi.stubGlobal('ResizeObserver', TestResizeObserver);
	const store = new FileOverlayRegistry().store('workspace-1');
	for (const path of paths) {
		store.dispatch({
			input: { kind: 'file', resource: { key: path, path } },
			preview: false,
			type: 'file-opened',
		});
		if (unsaved.includes(path)) {
			store.dispatch({ id: `file:${path}`, type: 'unsaved-changed', unsaved: true });
		}
	}
	const content = {
		revert: vi.fn<(tabs: readonly FileTab[]) => void>(),
		save: vi.fn<FileTabContentPort['save']>(() => Promise.resolve([])),
	};
	const returnFocus = vi.fn<() => void>();
	const ports = {
		content,
		contentKeys: () => null,
		focusTerminal: () => undefined,
		reopen: () => undefined,
	};
	const layout = frameLayout();
	const reference = createRef<FileOverlayHandle>();
	const textEditor = createFileOverlayTextEditorSlot();
	function Overlay(): ReactNode {
		const requests = useFileOverlayFocusRequest(
			reference,
			() => null,
			() => null,
		);
		return (
			<FileOverlayHostStoreProvider
				breadcrumbs={NO_BREADCRUMBS}
				breadcrumbsRequest={requests.breadcrumbs}
				changeDiffView={() => undefined}
				changes={null}
				commands={NO_COMMANDS}
				contents={null}
				diffView={DEFAULT_FILE_OVERLAY_DIFF_VIEW}
				editor={NO_EDITOR}
				dispatch={(event) => {
					dispatchFileOverlayEvent(store, event, ports);
				}}
				focusRequest={requests.focus}
				focusTerminal={() => undefined}
				gitDecorations={null}
				listFolderImages={() => Promise.resolve(null)}
				platform='standard'
				renderBlame={null}
				renderGitGraph={null}
				replacePreviews={null}
				returnFocus={returnFocus}
				shortcutLabels={{ closeOverlay: undefined, toggleFull: undefined }}
				store={store}
				textEditor={textEditor}
				workspaceId='workspace'
			>
				<FileOverlayFrame drop={null} layout={layout} />
				<FileOverlayCloseDialog />
			</FileOverlayHostStoreProvider>
		);
	}
	render(
		<OrchbeeI18nProvider locale='en-US'>
			<Overlay />
		</OrchbeeI18nProvider>,
	);
	const requestClose = (
		target: Extract<Parameters<typeof store.dispatch>[0], { type: 'close-requested' }>['target'],
	): void => {
		act(() => {
			dispatchFileOverlayEvent(store, { target, type: 'close-requested' }, ports);
		});
	};
	const openIds = (): readonly string[] => store.state.getState().tabs.tabs.map((tab) => tab.id);
	return { content, openIds, requestClose, returnFocus, store };
}

describe('the file overlay save question', () => {
	it('asks about an unsaved tab with Save focused, and Esc keeps it, giving its tab the keys', async () => {
		const { content, openIds, requestClose, store } = renderOverlay(
			['/w/a.ts', '/w/b.ts'],
			['/w/a.ts'],
		);

		requestClose({ ids: ['file:/w/a.ts', 'file:/w/b.ts'], kind: 'tabs' });

		const question = await screen.findByRole('alertdialog', {
			name: 'Do you want to save the changes you made to a.ts?',
		});
		await waitFor(() =>
			expect(document.activeElement).toBe(within(question).getByRole('button', { name: 'Save' })),
		);
		fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

		await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
		expect(openIds()).toEqual(['file:/w/a.ts', 'file:/w/b.ts']);
		expect(store.state.getState().tabs.pendingClose).toBeNull();
		expect(content.save).not.toHaveBeenCalled();
		// The question showed the tab it asked about, which keeps the keys after it.
		await waitFor(() =>
			expect(document.activeElement).toBe(screen.getByRole('tab', { name: /^a\.ts/u })),
		);
	});

	it("names ten of many unsaved files, and Don't Save drops their edits and gives the keys back", async () => {
		const paths = Array.from({ length: 12 }, (_, index) => `/w/file-${index + 1}.ts`);
		const { content, openIds, requestClose, returnFocus, store } = renderOverlay(paths, paths);

		requestClose({ kind: 'overlay' });

		const question = await screen.findByRole('alertdialog', {
			name: 'Do you want to save the changes to the following 12 files?',
		});
		expect(within(question).getByText('file-10.ts')).toBeDefined();
		expect(within(question).queryByText('file-11.ts')).toBeNull();
		expect(within(question).getByText('…2 additional files not shown')).toBeDefined();
		await waitFor(() =>
			expect(document.activeElement).toBe(
				within(question).getByRole('button', { name: 'Save All' }),
			),
		);
		fireEvent.click(within(question).getByRole('button', { name: 'Don’t Save' }));

		await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
		expect(content.revert.mock.calls.map(([tabs]) => tabs.length)).toEqual([12]);
		expect(openIds()).toEqual([]);
		expect(store.state.getState().mode.kind).toBe('closed');
		await waitFor(() => expect(returnFocus).toHaveBeenCalledOnce());
	});
});
