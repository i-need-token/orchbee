// @vitest-environment jsdom

import { ActionRuntime } from '@orchbee/actions';
import { OrchbeeI18nProvider } from '@orchbee/i18n';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_FILE_OVERLAY_DIFF_VIEW, fileTabPath } from '../../../../model';
import { FileOverlayRegistry } from '../../../../workspace-stores';
import type {
	FileOverlayBreadcrumbs,
	FileOverlayCommands,
	FileOverlayEditorHost,
	FileOverlayFrameLayout,
	FileOverlayHandle,
	FileOverlayPanelView,
} from '../../../file-overlay-contract';
import { FileOverlayFrame } from '../components/file-overlay-frame/FileOverlayFrame';
import {
	createFileOverlayTextEditorSlot,
	FileOverlayHostStoreProvider,
} from '../contexts/file-overlay-host-store';
import { FileOverlayHost } from '../FileOverlayHost';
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

class TestResizeObserver {
	public disconnect(): void {}
	public observe(_target: Element): void {}
	public unobserve(_target: Element): void {}
}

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

/** The overlay's frame with a tab for each path, and the handle the Workbench asks for the keys by. */
function renderOverlay(paths: readonly string[]) {
	vi.stubGlobal('ResizeObserver', TestResizeObserver);
	const store = new FileOverlayRegistry().store('workspace-1');
	for (const path of paths) {
		store.dispatch({
			input: { kind: 'file', resource: { key: path, path } },
			preview: false,
			type: 'file-opened',
		});
	}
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
					store.dispatch(event);
				}}
				focusRequest={requests.focus}
				focusTerminal={() => undefined}
				gitDecorations={null}
				listFolderImages={() => Promise.resolve(null)}
				platform='standard'
				renderBlame={null}
				renderGitGraph={null}
				replacePreviews={null}
				returnFocus={() => undefined}
				shortcutLabels={{ closeOverlay: undefined, toggleFull: undefined }}
				store={store}
				textEditor={textEditor}
				workspaceId='workspace'
			>
				<FileOverlayFrame drop={null} layout={layout} />
			</FileOverlayHostStoreProvider>
		);
	}
	render(
		<OrchbeeI18nProvider locale='en-US'>
			<Overlay />
		</OrchbeeI18nProvider>,
	);
	const tabId = (path: string): string =>
		store.state.getState().tabs.tabs.find((tab) => fileTabPath(tab.input) === path)?.id ?? '';
	return { reference, store, tabId };
}

/**
 * The overlay where Panels show the Workspace's files, one of which is the active tab, with what this
 * window alone holds shown in the floating window's `content`.
 */
function createWindowOverlay() {
	vi.stubGlobal('ResizeObserver', TestResizeObserver);
	const store = new FileOverlayRegistry().store('workspace-1');
	store.dispatch({
		closed: [],
		contents: [
			{
				input: { kind: 'file', resource: { key: '/a.ts', path: '/a.ts' } },
				machine: undefined,
				terminal: undefined,
			},
		],
		type: 'tabs-synced',
	});
	const panelTabId = store.state.getState().tabs.tabs[0]?.id ?? '';
	store.dispatch({ id: panelTabId, type: 'tab-activated' });
	const reference = createRef<FileOverlayHandle>();
	const overlay = ({
		content = null,
		panelViews = [],
	}: {
		readonly content?: HTMLElement | null;
		readonly panelViews?: readonly FileOverlayPanelView[];
	}): ReactNode => (
		<OrchbeeI18nProvider locale='en-US'>
			<FileOverlayHost
				breadcrumbs={NO_BREADCRUMBS}
				changeDiffView={() => undefined}
				changes={null}
				commands={NO_COMMANDS}
				contents={null}
				diffView={DEFAULT_FILE_OVERLAY_DIFF_VIEW}
				dispatch={(event) => {
					store.dispatch(event);
				}}
				editor={NO_EDITOR}
				focusTerminal={() => undefined}
				frameDrop={null}
				gitDecorations={null}
				layout={{
					front: content !== null,
					kind: 'window',
					panelViews,
					slots: {
						content,
						count: 1,
						pipTitle: null,
						titleActions: null,
						titleActionsMost: 0,
					},
				}}
				listFolderImages={async () => null}
				platform='standard'
				ref={reference}
				renderBlame={null}
				renderGitGraph={null}
				replacePreviews={null}
				returnFocus={() => undefined}
				shortcutLabels={{ closeOverlay: undefined, toggleFull: undefined }}
				store={store}
				workspaceId='workspace-1'
			/>
		</OrchbeeI18nProvider>
	);
	return { overlay, panelTabId, reference, store };
}

describe('the file overlay focus request', () => {
	it('gives the keys to the tab an ask follows once the row shows it, and only for that ask', () => {
		const { reference, store, tabId } = renderOverlay(['/a.ts', '/b.ts', '/c.ts']);
		act(() => {
			store.dispatch({ id: tabId('/a.ts'), type: 'tab-activated' });
			reference.current?.focus();
		});
		expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'a.ts' }));
		const elsewhere = document.body.appendChild(document.createElement('button'));
		elsewhere.focus();
		act(() => {
			store.dispatch({ id: tabId('/b.ts'), type: 'tab-activated' });
		});
		expect(document.activeElement).toBe(elsewhere);
		elsewhere.remove();
	});

	it('opens the tooltip of a tab a key moves to, not of one that holds the keys for its content', () => {
		const { reference } = renderOverlay(['/a.ts', '/b.ts']);
		const tooltip = (): string | null | undefined =>
			document.querySelector('[data-slot="tooltip-content"]')?.textContent;
		act(() => {
			reference.current?.focus();
		});
		expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'b.ts' }));
		expect(tooltip()).toBeUndefined();
		fireEvent.keyDown(screen.getByRole('tab', { name: 'b.ts' }), { key: 'ArrowLeft' });
		expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'a.ts' }));
		expect(tooltip()).toBe('/a.ts');
	});

	it('gives the keys to the view of the Panel whose tab is active once it shows, the overlay closed', () => {
		const { overlay, panelTabId, reference, store } = createWindowOverlay();
		const panel = document.body.appendChild(document.createElement('div'));
		const { rerender } = render(overlay({}));
		act(() => {
			reference.current?.focus();
		});
		expect(store.state.getState().mode.kind).toBe('closed');
		rerender(
			overlay({
				panelViews: [
					{
						actionScopeId: 'panel-file:content-1',
						contentId: 'content-1',
						element: panel,
						heldElsewhere: false,
						label: 'a.ts',
						tabId: panelTabId,
						titleActions: null,
						titleActionsSize: 'icon-xs',
					},
				],
			}),
		);
		expect(document.activeElement).toBe(
			panel.querySelector('[data-slot="file-overlay-panel-view"]'),
		);
		panel.remove();
	});

	it('leaves in front what opens in the window while a file a Panel shows is the active one', () => {
		const { overlay, panelTabId, reference, store } = createWindowOverlay();
		const openNew = (name: string): void => {
			store.dispatch({ input: { kind: 'untitled', name }, preview: false, type: 'file-opened' });
		};
		openNew('Untitled-1');
		store.dispatch({ id: panelTabId, type: 'tab-activated' });
		const content = document.body.appendChild(document.createElement('div'));
		render(overlay({ content }));
		act(() => {
			openNew('Untitled-2');
			reference.current?.focusRow();
		});
		const opened = screen.getByRole('tabpanel', { name: 'Untitled-2' });
		expect(document.activeElement?.contains(opened)).toBe(true);
		expect(content.contains(document.activeElement)).toBe(true);
		content.remove();
	});
});
