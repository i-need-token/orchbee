import { ActionRuntime } from '@orchbee/actions';
import { OrchbeeI18nProvider, resolveOrchbeeLocale } from '@orchbee/i18n';
import { TooltipProvider } from '@orchbee/ui/components';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';

import { DEFAULT_TERMINAL_PRESENTATION_CONFIGURATION_SOURCE } from '../terminal-presentation';
import {
	ProjectedTerminalSurfaceCapabilityContext,
	createBrowserTerminalPlatformEffects,
	registerTerminalProductFonts,
	type ProjectedTerminalSurfaceCapability,
} from '../workbench-client';
import { TerminalIslandPreview } from './components/terminal-island-preview/TerminalIslandPreview';
import { PreviewProjectionClient } from './PreviewProjectionClient';
import { PreviewTerminal } from './PreviewTerminal';

/** The platforms that write keys as Apple's do. */
const APPLE_PLATFORM = /^(?:Mac|iPhone|iPad|iPod)/u;

/**
 * Starts the page that shows one terminal in a Panel and in terminal islands at once, for working
 * on the island; only the development server serves it. The terminal is the page's own, in a Host's
 * place, so the page reaches no Session.
 */
export function startTerminalIslandPreview(view: Window): void {
	const { document, navigator } = view;
	const container = document.querySelector('#root');
	if (container === null) return;
	registerTerminalProductFonts(document);
	document.documentElement.dataset['theme'] = 'dark';
	const terminal = new PreviewTerminal({
		promptAtTop: new URLSearchParams(view.location.search).has('prompt-at-top'),
	});
	const actionRuntime = new ActionRuntime();
	const capability: ProjectedTerminalSurfaceCapability = {
		documentElement: document.documentElement,
		observeTerminalMetadata: () => undefined,
		platformEffects: createBrowserTerminalPlatformEffects({
			getClipboardTextWriter: () => (text) => navigator.clipboard.writeText(text),
			hasTransientUserActivation: () => navigator.userActivation.isActive,
			isSecureContext: () => view.isSecureContext,
			openExternal: () => undefined,
		}),
		preferredLocales: navigator.languages,
		presentationConfigurationSource: DEFAULT_TERMINAL_PRESENTATION_CONFIGURATION_SOURCE,
		projectionClient: new PreviewProjectionClient(terminal, view),
		shortcutPlatform: APPLE_PLATFORM.test(navigator.platform) ? 'apple' : 'standard',
	};
	const root = createRoot(container);
	root.render(
		createElement(
			OrchbeeI18nProvider,
			{ locale: resolveOrchbeeLocale(navigator.languages) },
			createElement(
				TooltipProvider,
				null,
				createElement(
					ProjectedTerminalSurfaceCapabilityContext.Provider,
					{ value: capability },
					createElement(TerminalIslandPreview, {
						actionRuntime,
						scopes: {
							island: actionRuntime.createScope('preview.island'),
							large: actionRuntime.createScope('preview.large'),
							panel: actionRuntime.createScope('preview.panel'),
							watch: actionRuntime.createScope('preview.watch'),
						},
						terminal,
					}),
				),
			),
		),
	);
	view.addEventListener(
		'pagehide',
		() => {
			root.unmount();
			actionRuntime.dispose();
		},
		{ once: true },
	);
}
