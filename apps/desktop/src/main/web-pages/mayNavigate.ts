/**
 * Where a page and its frames may go: the web, a blank document, and what the page made itself;
 * never this computer's files, Chromium's or DevTools' own pages, or another program through its
 * protocol.
 */
export function mayNavigate(address: string, mainFrame: boolean): boolean {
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
		default:
			return false;
	}
}
