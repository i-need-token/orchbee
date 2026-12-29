// @vitest-environment jsdom
import { ActionRuntime, type ActionScope } from '@orchbee/actions';
import { OrchbeeI18nProvider } from '@orchbee/i18n';
import { TooltipProvider } from '@orchbee/ui/components';
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { ApplicationLocaleController } from '../../../application-locale';
import { MemoryFileSessionPort } from '../../../file-session';
import {
	KeyboardShortcutSettingsController,
	loadKeyboardShortcutScopedRules,
} from '../../../keyboard-shortcuts';
import { TerminalSettingsController } from '../../../terminal-settings';
import { WebApplication } from '../../../web-application';
import { loadWorkbenchFileBarHost } from '../../../workbench';
import { inertWorkbenchAuthority } from '../../../__tests__/inertWorkbenchAuthority';
import { layOutPanelGroups } from '../../../__tests__/layOutPanelGroups';
import { memoryUserSettings } from '../../../__tests__/memoryUserSettings';
import {
	createSnapshotRuntime,
	fixtureWorkspaceId,
	snapshotContext,
	snapshotDirectory,
	snapshotWorkspace,
	workbenchSnapshot,
} from '../../../__tests__/server-workbench-snapshot';

const FILE_BAR_ACTION_PREFIX = 'workbench.file-bar.';
/** The room of the docked layout, whose width decides whether the File Bar docks. */
const LAYOUT_ROOM = '[data-slot="workbench-right-panel"]';
/** The panel groups that fill that room. */
const LAYOUT_GROUP = `${LAYOUT_ROOM} [data-slot="resizable-panel-group"]`;

/**
 * How long the File Bar's views may take to show once it is first shown. The first test to show it
 * imports the views' chunk, whose modules the runner transforms on that first import: over four
 * seconds on an idle machine, and longer while a full gate loads it.
 */
const FILE_BAR_LOAD_TIMEOUT = 20_000;

/**
 * The window the Desktop composition root builds, down to the Workbench, with the Actions and file
 * sessions it makes observable. Workspace 1 of two is active.
 */
async function composeWindow() {
	const observers = new Map<() => void, Set<Element>>();
	class TestResizeObserver {
		readonly #notify: () => void;
		readonly #targets = new Set<Element>();
		public constructor(callback: (entries: readonly []) => void) {
			this.#notify = () => callback([]);
			observers.set(this.#notify, this.#targets);
		}
		public disconnect(): void {
			observers.delete(this.#notify);
		}
		public observe(target: Element): void {
			this.#targets.add(target);
		}
		public unobserve(target: Element): void {
			this.#targets.delete(target);
		}
	}
	vi.stubGlobal('ResizeObserver', TestResizeObserver);
	// Nothing has a size until a test gives the docked layout one.
	let room = new DOMRect();
	vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
		function (this: HTMLElement) {
			return this.matches(`${LAYOUT_ROOM}, ${LAYOUT_GROUP}`) ? room : new DOMRect();
		},
	);
	layOutPanelGroups(() => room.width);
	Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {
		configurable: true,
		value: true,
	});
	const storage = { getItem: () => null, setItem: () => undefined };
	// As the composition root does, the File Bar's host and its shortcut rules load before anything
	// lists or shows it.
	const [fileBarHost, scopedShortcutRules] = await Promise.all([
		loadWorkbenchFileBarHost(),
		loadKeyboardShortcutScopedRules(),
	]);
	const actionRuntime = new ActionRuntime();
	const createScope = vi.spyOn(actionRuntime, 'createScope');
	const fileSessions = new MemoryFileSessionPort();
	const projectWorkspaceRuntime = createSnapshotRuntime(
		workbenchSnapshot(
			1,
			{
				directories: [snapshotDirectory(1), snapshotDirectory(2)],
				workspaces: [snapshotWorkspace(1), snapshotWorkspace(2)],
			},
			[snapshotContext(1, []), snapshotContext(2, [])],
		),
	);
	const terminalSettingsController = new TerminalSettingsController({
		themeTarget: document.createElement('div'),
		userSettings: memoryUserSettings(),
	});
	const keyboardShortcutSettingsController = new KeyboardShortcutSettingsController({
		platform: 'standard',
		scopedShortcuts: { entries: fileBarHost.scopedShortcuts, rules: scopedShortcutRules },
		storage,
	});
	const applicationLocaleController = new ApplicationLocaleController({
		documentElement: { dir: '', lang: '' },
		preferredLocales: ['en-US'],
		userSettings: memoryUserSettings(),
	});
	const container = document.createElement('div');
	document.body.append(container);
	const root = createRoot(container);
	onTestFinished(async () => {
		await React.act(async () => root.unmount());
		container.remove();
		actionRuntime.dispose();
		terminalSettingsController.dispose();
		keyboardShortcutSettingsController.dispose();
		applicationLocaleController.dispose();
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {
			configurable: true,
			value: false,
		});
	});
	await React.act(async () =>
		root.render(
			<OrchbeeI18nProvider locale='en-US'>
				<TooltipProvider>
					<WebApplication
						actionRuntime={actionRuntime}
						applicationLocaleController={applicationLocaleController}
						authority={inertWorkbenchAuthority()}
						fileBarHost={fileBarHost}
						fileSessionPort={fileSessions}
						keyboardShortcutSettingsController={keyboardShortcutSettingsController}
						layoutStorage={storage}
						projectWorkspaceRuntime={projectWorkspaceRuntime}
						shortcutPlatform='standard'
						terminalSettingsController={terminalSettingsController}
					/>
				</TooltipProvider>
			</OrchbeeI18nProvider>,
		),
	);
	const windowScope = (): ActionScope => {
		for (const result of createScope.mock.results) {
			if (result.type === 'return' && result.value.parent === null) return result.value;
		}
		throw new Error('The window created no Action scope.');
	};
	// Every Action the window's surfaces could list, in its own scope and every one beneath it.
	const fileBarActions = () =>
		actionRuntime
			.discover({ scope: windowScope(), source: 'command-surface' }, { includeDescendants: true })
			.filter((result) => result.descriptor.id.startsWith(FILE_BAR_ACTION_PREFIX));
	const toggleFileBar = async (): Promise<void> => {
		const toggle = fileBarActions().find(
			(action) => action.descriptor.id === 'workbench.file-bar.toggle',
		);
		if (toggle?.kind !== 'ready') throw new Error('Toggle File Bar takes no input.');
		await React.act(async () => {
			await actionRuntime.executePrepared(toggle.invocation).completion;
		});
	};
	/** Gives the docked layout a room of a width, as the window's own width does. */
	const widenLayout = async (width: number): Promise<void> => {
		await React.act(async () => {
			room = new DOMRect(0, 0, width, 800);
			for (const [notify, targets] of observers) {
				if ([...targets].some((target) => target.matches(LAYOUT_ROOM))) notify();
			}
		});
	};
	/** Opens Settings and returns the categories its navigation lists. */
	const openSettings = async (): Promise<string[]> => {
		await React.act(async () => {
			terminalSettingsController.open();
		});
		return [...container.querySelectorAll<HTMLElement>('[data-settings-category]')].map(
			(category) => category.dataset['settingsCategory'] ?? '',
		);
	};
	return {
		container,
		fileBarActions,
		fileSessions,
		openSettings,
		projectWorkspaceRuntime,
		toggleFileBar,
		widenLayout,
	};
}

// Each test renders the whole window, and one of them waits for the File Bar's chunk as well.
describe('the Desktop window composition', { timeout: FILE_BAR_LOAD_TIMEOUT + 10_000 }, () => {
	it('offers the File Bar and loads its views when it first shows', async () => {
		const composed = await composeWindow();
		expect(composed.fileBarActions().map((action) => action.descriptor.id)).toContain(
			'workbench.file-bar.toggle',
		);
		// It starts hidden, so nothing of it renders and no file session starts until a person shows
		// it.
		expect(composed.container.querySelector('[data-slot="file-bar"]')).toBeNull();
		expect(composed.fileSessions.openWorkspaces()).toEqual([]);

		await composed.toggleFileBar();

		const fileBar = composed.container.querySelector('aside[data-slot="file-bar"]');
		expect(fileBar?.getAttribute('aria-label')).toBe('File Bar');
		await vi.waitFor(
			() => expect(fileBar?.querySelector('[data-slot="file-bar-toggles-row"]')).not.toBeNull(),
			{ timeout: FILE_BAR_LOAD_TIMEOUT },
		);
		expect(await composed.openSettings()).toContain('file-bar');
	});

	it('keeps its views and the keys as the room to dock it comes and goes', async () => {
		const composed = await composeWindow();
		const overlay = () =>
			composed.container.querySelector('[data-slot="workbench-file-bar-overlay"]');
		await composed.widenLayout(700);
		await composed.toggleFileBar();
		await vi.waitFor(
			() => expect(overlay()?.querySelector('[data-slot="file-bar-view"]') ?? null).not.toBeNull(),
			{ timeout: FILE_BAR_LOAD_TIMEOUT },
		);
		const view = overlay()?.querySelector('[data-slot="file-bar-view"]') ?? null;
		const tab = overlay()?.querySelector<HTMLElement>('[role="tab"]') ?? null;
		await React.act(async () => tab?.focus());

		await composed.widenLayout(1400);
		expect(overlay()).toBeNull();
		expect(composed.container.querySelector('[data-slot="file-bar-view"]')).toBe(view);
		expect(document.activeElement).toBe(tab);

		await composed.widenLayout(700);
		expect(overlay()?.contains(view)).toBe(true);
		expect(document.activeElement).toBe(tab);

		// Without the keys it only steps aside.
		await composed.widenLayout(1400);
		await React.act(async () => tab?.blur());
		await composed.widenLayout(700);
		expect(composed.container.querySelector('[data-slot="file-bar"]')).toBeNull();
	});

	it('takes the width its divider gives it', async () => {
		const composed = await composeWindow();
		await composed.widenLayout(1_400);
		await composed.toggleFileBar();
		const column = () =>
			composed.container
				.querySelector('[data-slot="file-bar"]')
				?.closest<HTMLElement>('[data-slot="resizable-panel"]');
		const width = () => Math.round(column()?.offsetWidth ?? 0);
		expect(width()).toBe(300);

		// It docks on the right, so its divider widens it to the left.
		const divider = column()?.parentElement?.querySelector('[data-slot="resizable-handle"]');
		await React.act(async () => {
			divider?.dispatchEvent(
				new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'ArrowLeft' }),
			);
		});
		expect(width()).toBe(310);
	});

	it('opens a file session for a Workspace once the File Bar shows it, and keeps it while hidden', async () => {
		const composed = await composeWindow();
		await composed.toggleFileBar();
		expect(composed.fileSessions.openWorkspaces()).toEqual([fixtureWorkspaceId(1)]);

		// Hidden, the File Bar keeps the session for the editors and Source Control's questions.
		await composed.toggleFileBar();
		expect(composed.fileSessions.openWorkspaces()).toEqual([fixtureWorkspaceId(1)]);

		// A Workspace it has not shown in this run gets no session, and so no Git read, until it shows.
		await React.act(async () => {
			composed.projectWorkspaceRuntime.transition({
				type: 'workspace-activated',
				workspaceId: fixtureWorkspaceId(2),
			});
		});
		expect(composed.fileSessions.openWorkspaces()).not.toContain(fixtureWorkspaceId(2));

		await composed.toggleFileBar();
		expect(composed.fileSessions.openWorkspaces()).toContain(fixtureWorkspaceId(2));
	});
});
