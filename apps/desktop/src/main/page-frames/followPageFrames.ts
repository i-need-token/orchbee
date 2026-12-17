import {
	webFrameMain,
	type DownloadItem,
	type Event,
	type Input,
	type WebContents,
	type WebFrameMain,
} from 'electron';

import { admitsFileName } from '../file-host';

/** What the window does for the frames of its page, in which the File Bar shows HTML and PDF files. */
interface PageFrameHost {
	/** Whether the page keeps a key wherever it is pressed. */
	readonly keepsKey: (input: Input) => boolean;
	readonly openLink: (address: string) => void;
	/** Hands the page a key that only its frame would hear. */
	readonly pressKey: (input: Input) => void;
}

/**
 * Does for the frames of the window's page what the page cannot: hands it the keys it keeps, so that
 * they neither stay in the frame nor reach the window's menu, whose Close would take Ctrl+W; keeps a
 * page that an HTML file shows from leaving for another; and gives Chromium's PDF viewer, which knows a
 * file by its address alone, the file's name, and its links to the person's browser.
 */
export function followPageFrames(page: WebContents, host: PageFrameHost): void {
	page.on('before-input-event', (event, input) => {
		const frame = page.focusedFrame;
		if (input.type !== 'keyDown' || input.isComposing || !frame?.parent) return;
		if (host.keepsKey(input)) {
			event.preventDefault();
			host.pressKey(input);
		} else if (input.key === 'Escape' && pdfViewerAround(frame) !== null) {
			// The viewer has no use for it, where an HTML file's page says so itself.
			host.pressKey(input);
		}
	});
	page.on('will-frame-navigate', (details) => {
		if (details.frame?.parent === page.mainFrame && details.initiator !== page.mainFrame) {
			details.preventDefault();
		}
	});
	page.on('will-navigate', (details) => {
		// The viewer opens a link in place of the whole page.
		if (pdfViewerAround(page.focusedFrame) === null) return;
		details.preventDefault();
		host.openLink(details.url);
	});
	page.on('did-frame-navigate', (_event, _url, _code, _text, _main, processId, routingId) => {
		const frame = webFrameMain.fromId(processId, routingId);
		const name = frame === undefined || !isPdfViewer(frame) ? null : pdfFileName(frame.parent);
		if (name !== null) frame?.executeJavaScript(nameScript(name)).catch(() => undefined);
	});
	const { session } = page;
	const nameDownload = (_event: Event, item: DownloadItem, source: WebContents): void => {
		if (source !== page) return;
		const address = withoutHash(item.getURL());
		const shown = page.mainFrame.frames.find(({ url }) => withoutHash(url) === address);
		const name = pdfFileName(shown ?? null);
		if (name !== null && admitsFileName(name)) item.setSaveDialogOptions({ defaultPath: name });
	};
	session.on('will-download', nameDownload);
	page.once('destroyed', () => session.off('will-download', nameDownload));
}

/** Chromium shows a PDF file in an extension of its own, the only one the window has. */
function isPdfViewer(frame: WebFrameMain): boolean {
	return frame.url.startsWith('chrome-extension:');
}

/** The PDF viewer that a frame belongs to; null for any other frame. */
function pdfViewerAround(frame: WebFrameMain | null): WebFrameMain | null {
	for (let each = frame; each !== null; each = each.parent) if (isPdfViewer(each)) return each;
	return null;
}

function withoutHash(address: string): string {
	return address.split('#', 1)[0] ?? '';
}

/** The name of the PDF file in a frame, which the page writes after the file's address. */
function pdfFileName(frame: WebFrameMain | null): string | null {
	const hash = frame?.url.split('#', 2)[1];
	return hash === undefined ? null : new URLSearchParams(hash).get('name');
}

/** Has the PDF viewer call a file without a title of its own by `name`, not by its address. */
function nameScript(name: string): string {
	return `customElements.whenDefined('pdf-viewer').then(() => {
		const viewer = document.querySelector('pdf-viewer');
		const name = ${JSON.stringify(name)};
		if (viewer.fileName_ !== '' && viewer.title_ === viewer.fileName_) viewer.title_ = name;
		Object.defineProperty(viewer, 'fileName_', { get: () => name, set: () => undefined });
	})`;
}
