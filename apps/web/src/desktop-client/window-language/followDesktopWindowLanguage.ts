import { DESKTOP_WINDOW_LANGUAGE_WINDOW_MESSAGE } from '@orchbee/desktop-client-protocol';

/**
 * Tells Main, through the preload, the language this document shows: once now, and again whenever it
 * changes, so the menus Main opens in the window follow Orchbee's language rather than the system's.
 */
export function followDesktopWindowLanguage(targetWindow: Window): void {
	const { documentElement } = targetWindow.document;
	let sent: string | null = null;
	const report = (): void => {
		const language = documentElement.lang;
		if (language === '' || language === sent) return;
		sent = language;
		targetWindow.postMessage(
			{ language, type: DESKTOP_WINDOW_LANGUAGE_WINDOW_MESSAGE },
			targetWindow.location.origin,
		);
	};
	const observer = new MutationObserver(report);
	observer.observe(documentElement, { attributeFilter: ['lang'] });
	report();
}
