import { EventEmitter } from 'node:events';

import type { ActionAvailability } from '@orchbee/actions';
import { createOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardEvent, Menu, MenuItem, MenuItemConstructorOptions } from 'electron';
import { describe, expect, it, vi } from 'vitest';

import {
	installDesktopApplicationMenu,
	type DesktopApplicationMenuTarget,
} from '../installDesktopApplicationMenu';

const ITEM_IDS = {
	closeWindow: 'desktop-window-close',
	forceReload: 'desktop-view-force-reload',
	reload: 'desktop-view-reload',
	secureKeyboardEntry: 'desktop-secure-keyboard-entry',
	toggleFullScreen: 'desktop-window-toggle-full-screen',
	toggleMaximized: 'desktop-window-toggle-maximized',
} as const;

const englishText = { applicationName: 'Orchbee Test', intl: createOrchbeeIntl('en-US') };

describe('installDesktopApplicationMenu', () => {
	it('labels every menu and item in the interface language', () => {
		for (const platform of ['darwin', 'win32'] as const) {
			const menuApi = createMenuApi(null);
			installDesktopApplicationMenu(
				{
					...createActions(),
					background: {
						getQuitAllAvailability: () => enabledAvailability(),
						getReopenAvailability: () => enabledAvailability(),
						invokeQuitAll: vi.fn<() => void>(),
						invokeReopen: vi.fn<() => void>(),
					},
					saveDiagnosticBundle: {
						getAvailability: () => enabledAvailability(),
						invoke: vi.fn<() => boolean>(() => true),
					},
				},
				{ applicationName: 'Orchbee Test', intl: createOrchbeeIntl('zh-CN') },
				platform,
				menuApi,
			);

			const roots = menuApi.setApplicationMenu.mock.calls[0]?.[0]?.items ?? [];
			// The macOS application menu is titled with the application's name.
			const [applicationMenu, ...otherRoots] = roots;
			const labels =
				platform === 'darwin'
					? [...menuLabels(applicationMenu?.submenu?.items ?? []), ...menuLabels(otherRoots)]
					: menuLabels(roots);
			expect(labels.length).toBeGreaterThan(roots.length);
			expect(labels.filter((label) => !/\p{Script=Han}/u.test(label))).toEqual([]);
		}
	});

	it('composes checked window and macOS security actions and restores the previous menu', () => {
		const previousMenu = fakeMenu([]);
		const actions = createActions();
		const menuApi = createMenuApi(previousMenu);

		const installation = installDesktopApplicationMenu(actions, englishText, 'darwin', menuApi);
		const installedMenu = menuApi.setApplicationMenu.mock.calls[0]?.[0];
		const secureItem = installedMenu?.getMenuItemById(ITEM_IDS.secureKeyboardEntry);
		const fullScreenItem = installedMenu?.getMenuItemById(ITEM_IDS.toggleFullScreen);
		const maximizedItem = installedMenu?.getMenuItemById(ITEM_IDS.toggleMaximized);
		expect(fullScreenItem?.accelerator).toBe('Control+Command+F');
		secureItem?.click({ triggeredByAccelerator: false }, undefined, undefined);
		fullScreenItem?.click({ triggeredByAccelerator: true }, undefined, undefined);
		maximizedItem?.click({ triggeredByAccelerator: false }, undefined, undefined);
		expect(actions.invokeToggleSecureKeyboardEntry).toHaveBeenCalledWith('menu');
		expect(actions.invokeToggleFullScreen).toHaveBeenCalledWith('keyboard');
		expect(actions.invokeToggleMaximized).toHaveBeenCalledWith('menu');

		actions.getSecureKeyboardEntryAvailability.mockReturnValue({
			checked: true,
			kind: 'enabled',
		});
		installedMenu?.items[0]?.submenu?.emit('menu-will-show', {});
		expect(secureItem).toMatchObject({ checked: true, enabled: true, visible: true });

		installation.dispose();
		expect(menuApi.setApplicationMenu).toHaveBeenLastCalledWith(previousMenu);
	});

	it('gives no key to what closes the window or loads it again', () => {
		for (const platform of ['darwin', 'linux', 'win32'] as const) {
			const menuApi = createMenuApi(null);
			installDesktopApplicationMenu(createActions(), englishText, platform, menuApi);
			const installedMenu = menuApi.setApplicationMenu.mock.calls[0]?.[0];
			for (const [id, role] of [
				[ITEM_IDS.closeWindow, 'close'],
				[ITEM_IDS.reload, 'reload'],
				[ITEM_IDS.forceReload, 'forceReload'],
			] as const) {
				expect(installedMenu?.getMenuItemById(id)).toMatchObject({ accelerator: '', role });
			}
		}
	});

	it('shows no zoom key that Workbench sizes text with, and keeps those where it has no use', () => {
		const textSizeKeys = ['=', '-', '0'].map((key) => `CommandOrControl+${key}`);
		for (const platform of ['darwin', 'linux', 'win32'] as const) {
			const menuApi = createMenuApi(null);
			installDesktopApplicationMenu(createActions(), englishText, platform, menuApi);

			const items = (menuApi.setApplicationMenu.mock.calls[0]?.[0]?.items ?? [])
				.flatMap((root) => root.submenu?.items ?? [])
				.filter(({ role }) => /zoom/iu.test(role ?? ''));
			const shown = items.filter(({ visible }) => visible);
			expect(shown.map(({ role }) => role)).toEqual(['resetZoom', 'zoomIn', 'zoomOut']);
			expect(shown.filter(({ accelerator }) => textSizeKeys.includes(accelerator ?? ''))).toEqual(
				[],
			);
			expect(items.map(({ accelerator }) => accelerator)).toEqual(
				expect.arrayContaining(textSizeKeys),
			);
		}
	});

	it('runs each macOS editing command once, in the web page with the keyboard or else where the system finds it', () => {
		const commands = {
			'Command+A': 'selectAll',
			'Command+C': 'copy',
			'Command+V': 'paste',
			'Command+X': 'cut',
			'Command+Z': 'undo',
			'Shift+Command+Z': 'redo',
		} as const;
		for (const inPage of [true, false]) {
			const actions = createActions();
			actions.editPage.mockReturnValue(inPage);
			const menuApi = createMenuApi(null);
			installDesktopApplicationMenu(actions, englishText, 'darwin', menuApi);
			const items = (menuApi.setApplicationMenu.mock.calls[0]?.[0]?.items ?? []).flatMap(
				(root) => root.submenu?.items ?? [],
			);
			for (const [accelerator, command] of Object.entries(commands)) {
				const holders = items.filter((item) => item.accelerator === accelerator);
				expect(holders).toHaveLength(1);
				// A role would run instead of the click.
				expect(holders[0]?.role).toBeUndefined();
				holders[0]?.click({ triggeredByAccelerator: true }, undefined, undefined);
				expect(actions.editPage).toHaveBeenLastCalledWith(command);
			}
			expect(menuApi.sendActionToFirstResponder.mock.calls.flat()).toEqual(
				inPage ? [] : Object.values(commands).map((command) => `${command}:`),
			);
		}
	});

	it('omits Secure Keyboard Entry outside macOS', () => {
		const actions = createActions();
		const menuApi = createMenuApi(null);

		installDesktopApplicationMenu(actions, englishText, 'linux', menuApi);

		const installedMenu = menuApi.setApplicationMenu.mock.calls[0]?.[0];
		expect(installedMenu?.getMenuItemById(ITEM_IDS.secureKeyboardEntry)).toBeNull();
		expect(actions.getSecureKeyboardEntryAvailability).not.toHaveBeenCalled();
		expect(installedMenu?.getMenuItemById(ITEM_IDS.toggleFullScreen)?.accelerator).toBe('F11');
	});
});

function createActions() {
	return {
		editPage: vi.fn<DesktopApplicationMenuTarget['editPage']>().mockReturnValue(false),
		getSecureKeyboardEntryAvailability: vi
			.fn<DesktopApplicationMenuTarget['getSecureKeyboardEntryAvailability']>()
			.mockReturnValue(enabledAvailability()),
		getToggleFullScreenAvailability: vi
			.fn<DesktopApplicationMenuTarget['getToggleFullScreenAvailability']>()
			.mockReturnValue(enabledAvailability()),
		getToggleMaximizedAvailability: vi
			.fn<DesktopApplicationMenuTarget['getToggleMaximizedAvailability']>()
			.mockReturnValue(enabledAvailability()),
		invokeToggleFullScreen: vi
			.fn<DesktopApplicationMenuTarget['invokeToggleFullScreen']>()
			.mockReturnValue(true),
		invokeToggleMaximized: vi
			.fn<DesktopApplicationMenuTarget['invokeToggleMaximized']>()
			.mockReturnValue(true),
		invokeToggleSecureKeyboardEntry: vi
			.fn<DesktopApplicationMenuTarget['invokeToggleSecureKeyboardEntry']>()
			.mockReturnValue(true),
	};
}

function createMenuApi(applicationMenu: Menu | null) {
	return {
		buildFromTemplate: vi.fn<(template: Array<MenuItemConstructorOptions | MenuItem>) => Menu>(
			(template) => {
				return fakeMenu(
					template.map((item) =>
						isFakeMenuItem(item) ? item : fakeMenuItem(item as MenuItemConstructorOptions),
					),
				);
			},
		),
		getApplicationMenu: vi.fn<() => Menu | null>(() => applicationMenu),
		sendActionToFirstResponder: vi.fn<(action: string) => void>(),
		setApplicationMenu: vi.fn<(menu: Menu | null) => void>(),
	};
}

function enabledAvailability(): ActionAvailability {
	return { checked: false, kind: 'enabled' };
}

/** Every label a menu shows, its submenus' included; separators show none. */
function menuLabels(items: readonly MenuItem[]): string[] {
	return items.flatMap((item) => [
		...(item.type === 'separator' ? [] : [item.label]),
		...menuLabels(item.submenu?.items ?? []),
	]);
}

function fakeMenu(items: MenuItem[]): Menu {
	const emitter = new EventEmitter();
	const menu = Object.assign(emitter, {
		getMenuItemById: (id: string): MenuItem | null => {
			for (const item of menu.items) {
				if (item.id === id) return item;
				const nested = item.submenu?.getMenuItemById(id);
				if (nested !== null && nested !== undefined) return nested;
			}
			return null;
		},
		items,
	}) as unknown as Menu;
	return menu;
}

function fakeMenuItem(options: MenuItemConstructorOptions): MenuItem {
	const submenu = Array.isArray(options.submenu)
		? fakeMenu(options.submenu.map((item) => fakeMenuItem(item)))
		: options.submenu;
	let item: MenuItem;
	item = {
		__fakeMenuItem: true,
		accelerator: options.accelerator ?? null,
		checked: options.checked ?? false,
		click: (event: KeyboardEvent) => options.click?.(item, undefined, event),
		enabled: options.enabled ?? true,
		id: options.id ?? '',
		label: options.label ?? '',
		registerAccelerator: options.registerAccelerator ?? true,
		role: options.role,
		submenu,
		type: options.type ?? 'normal',
		visible: options.visible ?? true,
	} as unknown as MenuItem;
	return item;
}

function isFakeMenuItem(item: MenuItemConstructorOptions | MenuItem): item is MenuItem {
	return '__fakeMenuItem' in item;
}
