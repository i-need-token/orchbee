import { normalizePermittedExternalTerminalUrl } from '@orchbee/terminal';
import type { SettingsPlatform } from '@orchbee/workbench-client-protocol';
import { createMemoryHistory } from '@tanstack/react-router';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';

import { ApplicationLocaleController } from '../application-locale';
import { createWebApplicationRouting } from '../application-routing';
import {
	KeyboardShortcutSettingsController,
	loadKeyboardShortcutScopedRules,
} from '../keyboard-shortcuts';
import { runApplicationCleanup } from '../runApplicationCleanup';
import { TerminalInteractionSettingsController } from '../terminal-interaction-settings';
import { TerminalSettingsController } from '../terminal-settings';
import { settingChange } from '../user-settings';
import { loadWorkbenchFileBarHost, type WorkbenchShortcutPlatform } from '../workbench';
import {
	createBrowserTerminalPlatformEffects,
	createDemoWorkbenchRuntime,
	createServerTerminalColorsSource,
	ProjectedTerminalSurface,
	registerTerminalProductFonts,
} from '../workbench-client';
import { DemoPair } from './components/demo-pair/DemoPair';
import { DemoStage } from './components/demo-stage/DemoStage';
import { createDemoSessions } from './createDemoSessions';
import { createDemoUserSettings } from './createDemoUserSettings';
import { DemoTour, type DemoEpisodeParts } from './DemoTour';
import { loadDemoTerminalInterface } from './loadDemoTerminalInterface';
import { readDemoOptions } from './readDemoOptions';
import { warmDemoCodeEditor } from './warmDemoCodeEditor';

/** The simulated machine's home folder, which paths show as `~`. */
const HOME_DIRECTORY = '/Users/demo';

type PageStorage = Pick<Storage, 'getItem' | 'setItem'>;
type ThemePreferencesSource = Parameters<typeof createServerTerminalColorsSource>[0];
type ThemePreferencesSnapshot = ReturnType<ThemePreferencesSource['getSnapshot']>;

/**
 * The theme preferences of a terminal window that stays dark beside a Workbench in any theme, as a
 * person's own terminal app keeps its colors whatever the desktop application's are.
 */
function darkThemePreferences(source: ThemePreferencesSource): ThemePreferencesSource {
	let last: {
		readonly dark: ThemePreferencesSnapshot;
		readonly from: ThemePreferencesSnapshot;
	} | null = null;
	return {
		getSnapshot: () => {
			const from = source.getSnapshot();
			if (last?.from !== from) {
				const preferences = { ...from.preferences, applicationTheme: 'dark' as const };
				const presented =
					from.presented === from.preferences
						? preferences
						: { ...from.presented, applicationTheme: 'dark' as const };
				last = { dark: { preferences, presented }, from };
			}
			return last.dark;
		},
		subscribeSnapshot: (listener) => source.subscribeSnapshot(listener),
	};
}

/**
 * The demo's Desktop window shows as the focused window it would be, so its focused Panel's Agent
 * counts as seen, though the window never takes the page's focus.
 */
function demoWindowFocused(): boolean {
	return true;
}

/** What the Workbench would keep on this device, kept for this visit alone. */
function visitStorage(): PageStorage {
	const items = new Map<string, string>();
	return {
		getItem: (key) => items.get(key) ?? null,
		setItem: (key, value) => {
			items.set(key, value);
		},
	};
}

/** The visitor's own system, so shortcuts and Settings read as theirs. */
function readPlatform(platform: string): {
	readonly ctrlCCopiesSelection: boolean;
	readonly settings: SettingsPlatform;
	readonly shortcuts: WorkbenchShortcutPlatform;
} {
	if (/^(?:Mac|iPhone|iPad|iPod)/u.test(platform)) {
		return { ctrlCCopiesSelection: false, settings: 'macos', shortcuts: 'apple' };
	}
	const windows = platform.startsWith('Win');
	return {
		ctrlCCopiesSelection: windows,
		settings: windows ? 'windows' : 'linux',
		shortcuts: 'standard',
	};
}

async function run(targetWindow: Window, rootElement: HTMLElement): Promise<void> {
	const { document, location, navigator } = targetWindow;
	const documentElement = document.documentElement;
	const options = readDemoOptions(location.search);
	const platform = readPlatform(navigator.platform);
	// The File Bar's code loads before anything lists its shortcuts or shows it, as in Desktop.
	const [fileBarHost, scopedShortcutRules] = await Promise.all([
		loadWorkbenchFileBarHost(),
		loadKeyboardShortcutScopedRules(),
	]);
	const userSettings = createDemoUserSettings(
		{ 'appearance.mode': options.theme, 'general.language': options.language },
		platform.settings,
	);
	const applicationLocaleController = new ApplicationLocaleController({
		documentElement,
		preferredLocales: navigator.languages,
		userSettings,
	});
	const keyboardShortcutSettingsController = new KeyboardShortcutSettingsController({
		platform: platform.shortcuts,
		scopedShortcuts: { entries: fileBarHost.scopedShortcuts, rules: scopedShortcutRules },
		storage: visitStorage(),
	});
	const systemTheme = targetWindow.matchMedia('(prefers-color-scheme: dark)');
	const terminalSettingsController = new TerminalSettingsController({
		systemTheme,
		themeTarget: documentElement,
		userSettings,
	});
	const terminalInteractionSettingsController = new TerminalInteractionSettingsController(
		userSettings,
	);
	const openExternal = (target: string): void => {
		const url = normalizePermittedExternalTerminalUrl(target);
		if (url !== null) targetWindow.open(url, '_blank', 'noopener,noreferrer');
	};
	const platformEffects = createBrowserTerminalPlatformEffects({
		getClipboardTextWriter: () => (text) => navigator.clipboard.writeText(text),
		hasTransientUserActivation: () => navigator.userActivation.isActive,
		isSecureContext: () => targetWindow.isSecureContext,
		openExternal,
	});
	const terminalColorsSource = createServerTerminalColorsSource(
		terminalSettingsController,
		systemTheme,
	);
	// Inside another page's frame, the terminal interface's window stands beside the Workbench in a
	// dark terminal of its own.
	const embedded = targetWindow.parent !== targetWindow;
	const interfaceColorsSource = embedded
		? createServerTerminalColorsSource(
				darkThemePreferences(terminalSettingsController),
				systemTheme,
			)
		: null;
	// Beside the terminal window, the Workbench is Desktop's window, whose Session switcher lists the
	// simulated Session.
	const sessions = embedded ? createDemoSessions() : undefined;
	// The real terminal interface, which every run of the story shares once the page loaded it.
	const terminalInterface = loadDemoTerminalInterface(targetWindow);
	// Each run of the story is a fresh Session in memory, with the Workbench's routes over it.
	const openEpisode = async (steps: number, signal: AbortSignal): Promise<DemoEpisodeParts> => {
		const runtime = await createDemoWorkbenchRuntime({
			applicationLocaleSource: applicationLocaleController,
			ctrlCCopiesSelection: platform.ctrlCCopiesSelection,
			documentElement,
			homeDirectory: HOME_DIRECTORY,
			interactionConfigurationSource: terminalInteractionSettingsController,
			interfaceColorsSource,
			keepUnshownScreens: options.keepUnshownScreens,
			paired: embedded,
			platformEffects,
			preferredLocales: navigator.languages,
			shortcutBindingSource: keyboardShortcutSettingsController,
			shortcutPlatform: platform.shortcuts,
			signal,
			steps,
			terminalColorsSource,
			terminalInterface: {
				macKeyboard: platform.settings === 'macos',
				module: terminalInterface.module,
				settings: userSettings.session,
			},
			terminalPresentationConfigurationSource: terminalSettingsController,
			view: targetWindow,
		});
		// The page's own address stays as the website set it; the Workbench moves in memory.
		const routing = createWebApplicationRouting(
			{
				actionRuntime: runtime.actionRuntime,
				agentNameSource: runtime.agentNameSource,
				agentObservationSource: runtime.agentObservationSource,
				applicationLocaleController,
				authority: runtime.authority,
				fileBarHost,
				fileSessionPort: runtime.fileSessionPort,
				keyboardShortcutSettingsController,
				layoutStorage: visitStorage(),
				openExternal,
				projectWorkspaceRuntime: runtime.projectWorkspaceRuntime,
				sessions,
				shortcutPlatform: platform.shortcuts,
				subscribeAgentNavigation: runtime.subscribeAgentNavigation,
				terminalInteractionSettingsController,
				terminalSettingsController,
				terminalSurface: ProjectedTerminalSurface,
				windowFocused: demoWindowFocused,
				workspaceLocationSource: runtime.workspaceLocationSource,
			},
			createMemoryHistory({ initialEntries: ['/'] }),
		);
		return { routing, runtime };
	};
	if (embedded) {
		// The framing page shows through around the window. A frame stays clear only while its
		// document keeps the light scheme of the page around it, whatever theme the window takes.
		documentElement.style.colorScheme = 'light';
		document.body.style.background = 'transparent';
	}
	const tour = new DemoTour({
		embedded,
		openEpisode,
		paused: options.paused,
		prepareCodeEditor: (signal) =>
			warmDemoCodeEditor(targetWindow, applicationLocaleController.current(), signal),
		reducedMotion: targetWindow.matchMedia('(prefers-reduced-motion: reduce)').matches,
		setDark: (dark) => {
			void userSettings.edit([settingChange('appearance.mode', dark ? 'dark' : 'light')]);
		},
		step: options.step,
		view: targetWindow,
	});
	if (sessions !== undefined) {
		// Dialogs and quick inputs, which show outside the Workbench, keep clear of the window's controls.
		documentElement.dataset['windowControls'] =
			platform.settings === 'macos' ? 'leading' : 'trailing';
	}
	const reactRoot = createRoot(rootElement);
	targetWindow.addEventListener(
		'pagehide',
		() => {
			runApplicationCleanup(
				[
					() => reactRoot.unmount(),
					() => tour.dispose(),
					() => keyboardShortcutSettingsController.dispose(),
					() => terminalSettingsController.dispose(),
					() => terminalInteractionSettingsController.dispose(),
					() => applicationLocaleController.dispose(),
				],
				'Demo cleanup failed.',
			);
		},
		{ once: true },
	);
	const onReload = (): void => location.reload();
	reactRoot.render(
		sessions === undefined
			? createElement(DemoStage, {
					applicationLocaleSource: applicationLocaleController,
					onReload,
					tour,
				})
			: createElement(DemoPair, {
					applicationLocaleSource: applicationLocaleController,
					onReload,
					sessions,
					system: platform.settings,
					tour,
				}),
	);
	terminalInterface.start();
	tour.start();
}

/**
 * Starts the website demo: the real Workbench over a Session simulated in this page, which no
 * Server backs and which ends with the page, with the tour that plays its story.
 */
export function startDemoRenderer(targetWindow: Window): void {
	const rootElement = targetWindow.document.querySelector('#root');
	if (!(rootElement instanceof HTMLElement)) {
		throw new Error('The Orchbee demo root element is missing.');
	}
	registerTerminalProductFonts(targetWindow.document);
	void run(targetWindow, rootElement);
}
