import { startDesktopServerWorkbench } from '../desktop-client';
import { registerTerminalProductFonts } from '../workbench-client';
import { resolveBrowserPreferenceStorage } from './resolveBrowserPreferenceStorage';
import { resolveCtrlCCopiesSelection } from './resolveCtrlCCopiesSelection';
import { resolveDesktopSystem } from './resolveDesktopSystem';
import { resolveShortcutPlatform } from './resolveShortcutPlatform';
import { resolveWebRuntimeMode } from './resolveWebRuntimeMode';

/** Starts the Workbench in a Desktop window. Any other page renders nothing. */
export function startWebRenderer(targetWindow: Window): void {
	const { document, location, navigator } = targetWindow;
	const runtimeMode = resolveWebRuntimeMode({
		protocol: location.protocol,
		search: location.search,
		userAgent: navigator.userAgent,
	});
	if (runtimeMode !== 'desktop') return;
	registerTerminalProductFonts(document);
	// Durable, so a window that starts again opens at the terminal it last focused in its Session.
	let focusRecoveryStorage: Pick<Storage, 'getItem' | 'setItem'> | undefined;
	try {
		focusRecoveryStorage = targetWindow.localStorage;
	} catch {
		focusRecoveryStorage = undefined;
	}
	startDesktopServerWorkbench(
		targetWindow,
		document.querySelector('#root'),
		document.documentElement,
		navigator.languages,
		resolveShortcutPlatform(navigator.platform),
		resolveDesktopSystem(navigator.platform),
		resolveCtrlCCopiesSelection(navigator.platform),
		{
			...(focusRecoveryStorage === undefined ? {} : { focusRecovery: focusRecoveryStorage }),
			preferences: resolveBrowserPreferenceStorage(() => targetWindow.localStorage),
		},
	);
}
