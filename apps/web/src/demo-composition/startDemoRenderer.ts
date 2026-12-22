import { resolveOrchbeeLocale } from '@orchbee/i18n';
import { normalizePermittedExternalTerminalUrl } from '@orchbee/terminal';
import type { SettingsPlatform } from '@orchbee/workbench-client-protocol';
import { createMemoryHistory } from '@tanstack/react-router';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';

import { ApplicationLocaleController, loadApplicationCatalog } from '../application-locale';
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
} from '../workbench-client';
import { DemoPair } from './components/demo-pair/DemoPair';
import { DemoStage } from './components/demo-stage/DemoStage';
import { createDemoSessions } from './createDemoSessions';
import { createDemoUserSettings } from './createDemoUserSettings';
import { DemoTour, type DemoEpisodeParts } from './DemoTour';
import { loadDemoTerminalInterface } from './loadDemoTerminalInterface';
import { readDemoOptions } from './readDemoOptions';
import { registerDemoTerminalFonts } from './registerDemoTerminalFonts';
import { setMacFonts } from './setMacFonts';
import { warmDemoCodeEditor } from './warmDemoCodeEditor';

/** The simulated machine's home folder, which paths show as `~`. */
const HOME_DIRECTORY = '/Users/demo';

/** The longest the first view waits for its terminals before it shows. */
const TERMINALS_WAIT_MILLISECONDS = 30_000;

/**
 * The simulated machine's system, a Mac's, which both windows show to every visitor whatever system
 * theirs is: a Mac's window controls, shortcuts and Settings, and its keyboard's labels. Its fonts
 * are a Mac's too (setMacFonts).
 */
const SYSTEM = {
	ctrlCCopiesSelection: false,
	macKeyboard: true,
	settings: 'macos',
	shortcuts: 'apple',
} as const satisfies {
	readonly ctrlCCopiesSelection: boolean;
	readonly macKeyboard: boolean;
	readonly settings: SettingsPlatform;
	readonly shortcuts: WorkbenchShortcutPlatform;
};

type PageStorage = Pick<Storage, 'getItem' | 'setItem'>;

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

function nextFrame(view: Window): Promise<void> {
	return new Promise((resolve) => {
		view.requestAnimationFrame(() => resolve());
	});
}

/**
 * Returns what resolves two frames after `ready`, once the terminals have drawn what they could not
 * before, or `TERMINALS_WAIT_MILLISECONDS` after the first view first asks, if that comes first.
 */
function terminalsArrival(view: Window, ready: Promise<unknown>): () => Promise<void> {
	const arrive = async (): Promise<void> => {
		await new Promise<void>((resolve) => {
			const timer = view.setTimeout(resolve, TERMINALS_WAIT_MILLISECONDS);
			void ready.then(() => {
				view.clearTimeout(timer);
				resolve();
			});
		});
		await nextFrame(view);
		await nextFrame(view);
	};
	let arrival: Promise<void> | null = null;
	return () => {
		arrival ??= arrive();
		return arrival;
	};
}

async function run(
	targetWindow: Window,
	rootElement: HTMLElement,
	terminalFonts: Promise<void>,
): Promise<void> {
	const { document, location, navigator } = targetWindow;
	const documentElement = document.documentElement;
	const options = readDemoOptions(location.search);
	// Its text, its editors' too, is set as a Mac sets it, before any of it shows.
	const fontsArrived = setMacFonts(targetWindow);
	// The File Bar's code loads before anything lists its shortcuts or shows it, as in Desktop.
	const [fileBarHost, scopedShortcutRules] = await Promise.all([
		loadWorkbenchFileBarHost(),
		loadKeyboardShortcutScopedRules(),
		loadApplicationCatalog(
			options.language === 'system' ? resolveOrchbeeLocale(navigator.languages) : options.language,
		),
	]);
	const userSettings = createDemoUserSettings(
		{ 'appearance.mode': options.theme, 'general.language': options.language },
		SYSTEM.settings,
	);
	const applicationLocaleController = new ApplicationLocaleController({
		documentElement,
		preferredLocales: navigator.languages,
		userSettings,
	});
	const keyboardShortcutSettingsController = new KeyboardShortcutSettingsController({
		platform: SYSTEM.shortcuts,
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
	// Inside another page's frame, the terminal interface's window stands beside the Workbench.
	const embedded = targetWindow.parent !== targetWindow;
	// Beside the terminal window, the Workbench is Desktop's window, whose Session switcher lists the
	// simulated Session, and so does the terminal interface's.
	const sessions = embedded ? createDemoSessions() : undefined;
	// The real terminal interface, which every run of the story shares once the page loaded it. It
	// starts loading once the File Bar's code is in, which the first view needs first and which its
	// module, the largest file the demo fetches, would otherwise hold back.
	const terminalInterface = loadDemoTerminalInterface(targetWindow);
	// Each run of the story is a fresh Session in memory, with the Workbench's routes over it.
	const openEpisode = async (steps: number, signal: AbortSignal): Promise<DemoEpisodeParts> => {
		const runtime = await createDemoWorkbenchRuntime({
			applicationLocaleSource: applicationLocaleController,
			ctrlCCopiesSelection: SYSTEM.ctrlCCopiesSelection,
			documentElement,
			homeDirectory: HOME_DIRECTORY,
			interactionConfigurationSource: terminalInteractionSettingsController,
			keepUnshownScreens: options.keepUnshownScreens,
			paired: embedded,
			platformEffects,
			preferredLocales: navigator.languages,
			shortcutBindingSource: keyboardShortcutSettingsController,
			shortcutPlatform: SYSTEM.shortcuts,
			signal,
			steps,
			terminalColorsSource,
			terminalInterface: {
				macKeyboard: SYSTEM.macKeyboard,
				module: terminalInterface,
				sessionName: sessions?.getSnapshot()?.current ?? null,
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
				otherMachines: runtime.session.otherMachines,
				projectWorkspaceRuntime: runtime.projectWorkspaceRuntime,
				sessions,
				shortcutPlatform: SYSTEM.shortcuts,
				subscribeAgentNavigation: runtime.subscribeAgentNavigation,
				terminalInteractionSettingsController,
				terminalSettingsController,
				terminalSurface: ProjectedTerminalSurface,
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
		fontsArrived,
		openEpisode,
		paused: options.paused,
		prepareCodeEditor: (signal) =>
			warmDemoCodeEditor(targetWindow, applicationLocaleController.current(), signal),
		reducedMotion: targetWindow.matchMedia('(prefers-reduced-motion: reduce)').matches,
		setDark: (dark) => {
			void userSettings.edit([settingChange('appearance.mode', dark ? 'dark' : 'light')]);
		},
		step: options.step,
		terminalsArrived: terminalsArrival(
			targetWindow,
			Promise.all([terminalFonts, terminalInterface]),
		),
		view: targetWindow,
	});
	if (sessions !== undefined) {
		// Dialogs and quick inputs, which show outside the Workbench, keep clear of the window's
		// controls, which stand at its start, as a Mac's do.
		documentElement.dataset['windowControls'] = 'leading';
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
					tour,
				}),
	);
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
	// The terminals' faces start loading first, before the code the first view needs.
	const terminalFonts = registerDemoTerminalFonts(targetWindow.document);
	void run(targetWindow, rootElement, terminalFonts);
}
