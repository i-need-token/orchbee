import { mayShowFile, showsFile, type PageFrame } from './page-files';

/** The site of the viewer Chromium shows a PDF in. */
const PDF_VIEWER = 'chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai';

function isPdfViewer(frame: PageFrame | null | undefined): boolean {
	try {
		return frame?.origin === PDF_VIEWER;
	} catch {
		// Electron answers nothing about a frame that is gone.
		return false;
	}
}

/**
 * Where a page and its frames may go when the document of `initiator` takes them there: the web, a
 * blank document, and what the page made itself, and from a file's document to other files; never
 * Chromium's or DevTools' own pages, or another program through its protocol. Chromium's PDF viewer
 * loads the PDF it shows in a frame at an address of its own.
 */
export function mayNavigate(
	address: string,
	mainFrame: boolean,
	initiator: PageFrame | null | undefined,
): boolean {
	let url: URL;
	try {
		url = new URL(address);
	} catch {
		return false;
	}
	switch (url.protocol) {
		case 'http:':
		case 'https:':
		case 'blob:':
			return true;
		case 'about:':
			return url.href === 'about:blank' || url.href === 'about:srcdoc';
		case 'data:':
			return !mainFrame;
		case 'file:':
			return showsFile(initiator) && mayShowFile(address);
		case 'chrome-extension:':
			return !mainFrame && address.startsWith(`${PDF_VIEWER}/`) && isPdfViewer(initiator);
		default:
			return false;
	}
}
