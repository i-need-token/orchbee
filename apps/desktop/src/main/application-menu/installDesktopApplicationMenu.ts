import type { ActionAvailability, ActionDisposable } from '@orchbee/actions';
import {
	desktopDiagnosticsMessages,
	desktopMenuMessages,
	desktopSecureKeyboardEntryMessages,
	desktopTrayMessages,
	desktopWindowMessages,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { Menu, type KeyboardEvent, type MenuItem, type MenuItemConstructorOptions } from 'electron';

import type { DesktopDiagnosticsActionSource } from '../diagnostics';
import type { DesktopSecureKeyboardEntryActionSource } from '../secure-keyboard-entry';
import type { EditCommand } from '../web-pages';
import type { DesktopWindowActionSource } from '../window-actions';

const DESKTOP_APPLICATION_MENU_ITEM_IDS = {
	closeWindow: 'desktop-window-close',
	forceReload: 'desktop-view-force-reload',
	quitAll: 'desktop-app-quit-all',
	quitKeepRunning: 'desktop-app-quit-keep-running',
	reload: 'desktop-view-reload',
	reopen: 'desktop-window-reopen',
	saveDiagnosticBundle: 'desktop-help-save-diagnostic-bundle',
	secureKeyboardEntry: 'desktop-secure-keyboard-entry',
	toggleFullScreen: 'desktop-window-toggle-full-screen',
	toggleMaximized: 'desktop-window-toggle-maximized',
} as const;

const DESKTOP_APPLICATION_MENU_ROOT_IDS = {
	application: 'desktop-application-menu',
	edit: 'desktop-edit-menu',
	file: 'desktop-file-menu',
	help: 'desktop-help-menu',
	view: 'desktop-view-menu',
	window: 'desktop-window-menu',
} as const;

/**
 * Takes away the key an item's role brings. `registerAccelerator` cannot: on macOS, Electron makes
 * every key an item shows work.
 */
const NO_KEY = '';

/**
 * What the menu's labels are formatted with. Every root and item carries a label of its own, so
 * none shows Electron's English default.
 */
export interface DesktopApplicationMenuText {
	readonly applicationName: string;
	readonly intl: IntlShape;
}

/** The diagnostic bundle Action, placed in the Help menu. */
interface DesktopApplicationMenuDiagnostics {
	getAvailability(): ActionAvailability;
	invoke(source: DesktopDiagnosticsActionSource): boolean;
}

/**
 * The macOS background items: Stop All Sessions and Quit…, which the code calls Quit All, just above
 * Command-Q in the application menu, and Open Orchbee in the Window menu while no window shows.
 */
interface DesktopApplicationMenuBackground {
	getQuitAllAvailability(): ActionAvailability;
	getReopenAvailability(): ActionAvailability;
	invokeQuitAll(): void;
	invokeReopen(): void;
}

export interface DesktopApplicationMenuTarget {
	readonly background?: DesktopApplicationMenuBackground | undefined;
	/** Runs a command of the macOS Edit menu in the web page with the keyboard; false where none has it. */
	editPage(command: EditCommand): boolean;
	getSecureKeyboardEntryAvailability(): ActionAvailability;
	getToggleFullScreenAvailability(): ActionAvailability;
	getToggleMaximizedAvailability(): ActionAvailability;
	invokeToggleFullScreen(source: DesktopWindowActionSource): boolean;
	invokeToggleMaximized(source: DesktopWindowActionSource): boolean;
	invokeToggleSecureKeyboardEntry(source: DesktopSecureKeyboardEntryActionSource): boolean;
	readonly saveDiagnosticBundle?: DesktopApplicationMenuDiagnostics | undefined;
}

interface DesktopApplicationMenuApi {
	buildFromTemplate(template: Array<MenuItemConstructorOptions | MenuItem>): Menu;
	getApplicationMenu(): Menu | null;
	sendActionToFirstResponder(action: string): void;
	setApplicationMenu(menu: Menu | null): void;
}

const defaultMenuApi: DesktopApplicationMenuApi = {
	buildFromTemplate: (template) => Menu.buildFromTemplate(template),
	getApplicationMenu: () => Menu.getApplicationMenu(),
	sendActionToFirstResponder: (action) => Menu.sendActionToFirstResponder(action),
	setApplicationMenu: (menu) => Menu.setApplicationMenu(menu),
};

/**
 * Installs the menu Electron's default menu would be, every root and item labeled from `text`, with
 * the window Actions, macOS Secure Keyboard Entry, the macOS background items and the diagnostic
 * bundle in it. The standard items keep their roles, so the system still performs them, and macOS
 * still fills some of them, such as Services, in its own language; those of the macOS Edit menu act in
 * the web page that has the keyboard first.
 */
export function installDesktopApplicationMenu(
	actions: DesktopApplicationMenuTarget,
	text: DesktopApplicationMenuText,
	platform: NodeJS.Platform,
	menuApi: DesktopApplicationMenuApi = defaultMenuApi,
): ActionDisposable {
	const previousMenu = menuApi.getApplicationMenu();
	const format = (descriptor: MessageDescriptor): string => text.intl.formatMessage(descriptor);
	const formatNamed = (descriptor: MessageDescriptor): string =>
		text.intl.formatMessage(descriptor, { application: text.applicationName });
	const standard = (
		role: NonNullable<MenuItemConstructorOptions['role']>,
		descriptor: MessageDescriptor,
	): MenuItemConstructorOptions => ({ label: format(descriptor), role });
	/** A zoom item under the first of its keys, and once more, unseen, under each other one. */
	const zoom = (
		role: 'resetZoom' | 'zoomIn' | 'zoomOut',
		descriptor: MessageDescriptor,
		keys: readonly string[],
	): MenuItemConstructorOptions[] =>
		keys.map((accelerator, index) => ({
			...standard(role, descriptor),
			accelerator,
			visible: index === 0,
		}));
	const darwin = platform === 'darwin';
	const background = darwin ? actions.background : undefined;
	const diagnostics = actions.saveDiagnosticBundle;

	/**
	 * An item of the Edit menu. On macOS its key does all the editing, as Chromium leaves these keys to
	 * the menu there: a web page hears the key first, and only one it leaves comes here. A page is a
	 * view of its own over the document, so the item names the page that has the keyboard rather than
	 * leave to its role which contents it reaches; anywhere else the system finds what has it, as the
	 * role would. Elsewhere the page and the document act on the keys themselves.
	 */
	const edit = (
		command: EditCommand,
		descriptor: MessageDescriptor,
		accelerator?: string,
	): MenuItemConstructorOptions => {
		if (!darwin) return standard(command, descriptor);
		return {
			...(accelerator === undefined ? {} : { accelerator }),
			click: () => {
				if (!actions.editPage(command)) menuApi.sendActionToFirstResponder(`${command}:`);
			},
			label: format(descriptor),
		};
	};
	const separator = (): MenuItemConstructorOptions => ({ type: 'separator' });
	// The item has no key: Workbench closes a terminal, a file or a web page with the key its role
	// would take, which must not close the window where nothing else takes it.
	const closeWindow = (descriptor: MessageDescriptor): MenuItemConstructorOptions => ({
		...standard('close', descriptor),
		accelerator: NO_KEY,
		id: DESKTOP_APPLICATION_MENU_ITEM_IDS.closeWindow,
	});
	const root = (
		id: string,
		label: string,
		submenu: MenuItemConstructorOptions[],
	): MenuItemConstructorOptions => ({ id, label, submenu });

	const applicationMenu: MenuItemConstructorOptions[] = darwin
		? [
				{ label: formatNamed(desktopMenuMessages.about), role: 'about' },
				separator(),
				standard('services', desktopMenuMessages.services),
				separator(),
				{ label: formatNamed(desktopMenuMessages.hide), role: 'hide' },
				standard('hideOthers', desktopMenuMessages.hideOthers),
				standard('unhide', desktopMenuMessages.showAll),
				separator(),
				{
					click: () => actions.invokeToggleSecureKeyboardEntry('menu'),
					id: DESKTOP_APPLICATION_MENU_ITEM_IDS.secureKeyboardEntry,
					label: format(desktopSecureKeyboardEntryMessages.toggle),
					type: 'checkbox',
				},
				separator(),
				...(background === undefined
					? [{ label: formatNamed(desktopMenuMessages.quit), role: 'quit' as const }]
					: [
							{
								click: () => background.invokeQuitAll(),
								id: DESKTOP_APPLICATION_MENU_ITEM_IDS.quitAll,
								label: format(desktopTrayMessages.quitAll),
							},
							// Command-Q stays the native quit and the menu's last item; it leaves the Sessions
							// running, which Stop All Sessions and Quit… just above it does not.
							{
								accelerator: 'Command+Q',
								id: DESKTOP_APPLICATION_MENU_ITEM_IDS.quitKeepRunning,
								label: formatNamed(desktopMenuMessages.quit),
								role: 'quit' as const,
							},
						]),
			]
		: [];
	const fileMenu: MenuItemConstructorOptions[] = darwin
		? [closeWindow(desktopMenuMessages.closeWindow)]
		: [
				platform === 'win32'
					? standard('quit', desktopMenuMessages.exit)
					: { label: formatNamed(desktopMenuMessages.quit), role: 'quit' },
			];
	const editMenu: MenuItemConstructorOptions[] = [
		edit('undo', desktopMenuMessages.undo, 'Command+Z'),
		edit('redo', desktopMenuMessages.redo, 'Shift+Command+Z'),
		separator(),
		edit('cut', desktopMenuMessages.cut, 'Command+X'),
		edit('copy', desktopMenuMessages.copy, 'Command+C'),
		edit('paste', desktopMenuMessages.paste, 'Command+V'),
		...(darwin
			? [
					edit(
						'pasteAndMatchStyle',
						desktopMenuMessages.pasteAndMatchStyle,
						'Command+Option+Shift+V',
					),
					edit('delete', desktopMenuMessages.delete),
					edit('selectAll', desktopMenuMessages.selectAll, 'Command+A'),
					separator(),
					{
						label: format(desktopMenuMessages.speech),
						submenu: [
							standard('startSpeaking', desktopMenuMessages.startSpeaking),
							standard('stopSpeaking', desktopMenuMessages.stopSpeaking),
						],
					},
				]
			: [
					edit('delete', desktopMenuMessages.delete),
					separator(),
					edit('selectAll', desktopMenuMessages.selectAll),
				]),
	];
	const viewMenu: MenuItemConstructorOptions[] = [
		// Reload and Force Reload stay clickable but have no key, so one that the page binds itself or
		// that reloads a web page never loads the whole window again.
		{
			...standard('reload', desktopMenuMessages.reload),
			accelerator: NO_KEY,
			id: DESKTOP_APPLICATION_MENU_ITEM_IDS.reload,
		},
		{
			...standard('forceReload', desktopMenuMessages.forceReload),
			accelerator: NO_KEY,
			id: DESKTOP_APPLICATION_MENU_ITEM_IDS.forceReload,
		},
		standard('toggleDevTools', desktopMenuMessages.toggleDeveloperTools),
		separator(),
		// Workbench sizes its terminals' text with Mod+=, Mod+- and Mod+0, so each item shows a key
		// that Workbench and a focused terminal leave to the window. The others act where the page
		// has no use for them, as in Settings.
		...zoom('resetZoom', desktopMenuMessages.actualSize, [
			...(darwin ? ['Shift+Command+0'] : []),
			'CommandOrControl+num0',
			'CommandOrControl+0',
		]),
		...zoom('zoomIn', desktopMenuMessages.zoomIn, [
			'CommandOrControl+Plus',
			'CommandOrControl+numadd',
			'CommandOrControl+=',
		]),
		...zoom('zoomOut', desktopMenuMessages.zoomOut, [
			...(darwin ? ['Shift+Command+-'] : []),
			'CommandOrControl+numsub',
			'CommandOrControl+-',
			...(darwin ? [] : ['Control+Shift+-']),
		]),
		separator(),
		{
			accelerator: darwin ? 'Control+Command+F' : 'F11',
			click: (_menuItem, _window, event) => {
				actions.invokeToggleFullScreen(invocationSource(event));
			},
			id: DESKTOP_APPLICATION_MENU_ITEM_IDS.toggleFullScreen,
			label: format(desktopWindowMessages.toggleFullScreen),
			type: 'checkbox',
		},
	];
	const windowMenu: MenuItemConstructorOptions[] = [
		standard('minimize', desktopMenuMessages.minimize),
		{
			click: (_menuItem, _window, event) => {
				actions.invokeToggleMaximized(invocationSource(event));
			},
			id: DESKTOP_APPLICATION_MENU_ITEM_IDS.toggleMaximized,
			label: format(desktopWindowMessages.toggleMaximized),
			type: 'checkbox',
		},
		...(darwin
			? [separator(), standard('front', desktopMenuMessages.bringAllToFront)]
			: [closeWindow(desktopMenuMessages.close)]),
		...(background === undefined
			? []
			: [
					{
						click: () => background.invokeReopen(),
						id: DESKTOP_APPLICATION_MENU_ITEM_IDS.reopen,
						label: format(desktopTrayMessages.open),
					},
				]),
	];

	const roots: MenuItemConstructorOptions[] = [
		...(darwin
			? [root(DESKTOP_APPLICATION_MENU_ROOT_IDS.application, text.applicationName, applicationMenu)]
			: []),
		root(DESKTOP_APPLICATION_MENU_ROOT_IDS.file, format(desktopMenuMessages.file), fileMenu),
		root(DESKTOP_APPLICATION_MENU_ROOT_IDS.edit, format(desktopMenuMessages.edit), editMenu),
		root(DESKTOP_APPLICATION_MENU_ROOT_IDS.view, format(desktopMenuMessages.view), viewMenu),
		root(DESKTOP_APPLICATION_MENU_ROOT_IDS.window, format(desktopMenuMessages.window), windowMenu),
		...(diagnostics === undefined
			? []
			: [
					{
						...root(DESKTOP_APPLICATION_MENU_ROOT_IDS.help, format(desktopMenuMessages.help), [
							{
								click: () => diagnostics.invoke('menu'),
								id: DESKTOP_APPLICATION_MENU_ITEM_IDS.saveDiagnosticBundle,
								label: format(desktopDiagnosticsMessages.saveBundle),
							},
						]),
						// The system's Help menu, to which macOS adds its search field.
						...(darwin ? { role: 'help' as const } : {}),
					},
				]),
	];
	const menu = menuApi.buildFromTemplate(roots);
	const observedSubmenus = Object.values(DESKTOP_APPLICATION_MENU_ROOT_IDS).flatMap((id) => {
		const submenu = menu.getMenuItemById(id)?.submenu;
		return submenu === undefined ? [] : [submenu];
	});

	const sync = (): void => {
		projectAvailability(
			menu.getMenuItemById(DESKTOP_APPLICATION_MENU_ITEM_IDS.toggleFullScreen),
			actions.getToggleFullScreenAvailability(),
		);
		projectAvailability(
			menu.getMenuItemById(DESKTOP_APPLICATION_MENU_ITEM_IDS.toggleMaximized),
			actions.getToggleMaximizedAvailability(),
		);
		if (darwin) {
			projectAvailability(
				menu.getMenuItemById(DESKTOP_APPLICATION_MENU_ITEM_IDS.secureKeyboardEntry),
				actions.getSecureKeyboardEntryAvailability(),
			);
		}
		if (background !== undefined) {
			projectAvailability(
				menu.getMenuItemById(DESKTOP_APPLICATION_MENU_ITEM_IDS.quitAll),
				background.getQuitAllAvailability(),
			);
			projectAvailability(
				menu.getMenuItemById(DESKTOP_APPLICATION_MENU_ITEM_IDS.reopen),
				background.getReopenAvailability(),
			);
		}
		if (diagnostics !== undefined) {
			projectAvailability(
				menu.getMenuItemById(DESKTOP_APPLICATION_MENU_ITEM_IDS.saveDiagnosticBundle),
				diagnostics.getAvailability(),
			);
		}
	};
	for (const submenu of observedSubmenus) submenu.on('menu-will-show', sync);
	sync();
	menuApi.setApplicationMenu(menu);

	let active = true;
	return {
		dispose: () => {
			if (!active) return;
			active = false;
			for (const submenu of observedSubmenus) submenu.off('menu-will-show', sync);
			menuApi.setApplicationMenu(previousMenu);
		},
	};
}

function invocationSource(event: KeyboardEvent): DesktopWindowActionSource {
	return event.triggeredByAccelerator === true ? 'keyboard' : 'menu';
}

function projectAvailability(item: MenuItem | null, availability: ActionAvailability): void {
	if (item === null) return;
	item.enabled = availability.kind === 'enabled';
	item.checked = availability.kind !== 'hidden' && availability.checked === true;
	item.visible = availability.kind !== 'hidden';
}
