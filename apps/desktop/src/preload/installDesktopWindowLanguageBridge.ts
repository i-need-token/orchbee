import {
	DESKTOP_WINDOW_LANGUAGE_IPC_CHANNEL,
	DesktopWindowLanguageWindowMessageSchema,
} from '@orchbee/desktop-client-protocol';

interface DesktopWindowLanguageIpc {
	send(channel: string, language: string): void;
}

interface DesktopWindowLanguageWindow {
	addEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void;
}

/** Forwards each language the page posts to its own window, and nothing else, to Main. */
export function installDesktopWindowLanguageBridge(
	ipc: DesktopWindowLanguageIpc,
	targetWindow: DesktopWindowLanguageWindow,
): void {
	targetWindow.addEventListener('message', (event) => {
		if (event.source !== targetWindow) return;
		const message = DesktopWindowLanguageWindowMessageSchema.safeParse(event.data);
		if (message.success) ipc.send(DESKTOP_WINDOW_LANGUAGE_IPC_CHANNEL, message.data.language);
	});
}
