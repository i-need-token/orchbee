import type { BeforeSendResponse, Certificate, HeadersReceivedResponse } from 'electron';

/** What leaves this computer: the page's own content and connections never take https. */
const OTHER_SERVERS = { urls: ['https://*/*'] };

interface PageRequest {
	/** The page that makes the request; absent for one that this process makes. */
	readonly webContentsId?: number | undefined;
}

/** What this needs of a page, as Electron's `WebContents` has it. */
export interface DesktopPageRequests {
	on(
		event: 'select-client-certificate',
		listener: (
			event: { preventDefault(): void },
			url: string,
			certificates: readonly Certificate[],
			answer: (certificate: Certificate) => void,
		) => void,
	): unknown;
	readonly session: {
		readonly webRequest: {
			onBeforeSendHeaders(
				filter: { urls: string[] },
				listener: (
					request: PageRequest & { readonly requestHeaders: Record<string, string> },
					answer: (response: BeforeSendResponse) => void,
				) => void,
			): void;
			onHeadersReceived(
				filter: { urls: string[] },
				listener: (
					request: PageRequest & { readonly responseHeaders?: Record<string, string[]> },
					answer: (response: HeadersReceivedResponse) => void,
				) => void,
			): void;
		};
	};
}

/**
 * Keeps `page` from telling other servers who is at this computer. The page loads the images a Markdown
 * file names, and what an HTML file's page names, from any https server. Such a server could leave a
 * cookie to know the same person by wherever else it is named, and one that asks for a client
 * certificate would be given the first that the system holds, which commonly names the person and their
 * employer. The page neither sends a cookie nor keeps one, and gives no certificate. Requests this
 * process makes stay as they are.
 */
export function withholdPageCredentials(page: DesktopPageRequests): void {
	const { webRequest } = page.session;
	webRequest.onBeforeSendHeaders(OTHER_SERVERS, ({ requestHeaders, webContentsId }, answer) => {
		answer({
			requestHeaders:
				webContentsId === undefined ? requestHeaders : withoutHeader(requestHeaders, 'cookie'),
		});
	});
	webRequest.onHeadersReceived(OTHER_SERVERS, ({ responseHeaders, webContentsId }, answer) => {
		answer(
			webContentsId === undefined || responseHeaders === undefined
				? {}
				: { responseHeaders: withoutHeader(responseHeaders, 'set-cookie') },
		);
	});
	page.on('select-client-certificate', (event, _url, _certificates, answer) => {
		event.preventDefault();
		// Electron reads null as no certificate, which its types leave out, and fails on no argument.
		Reflect.apply(answer, undefined, [null]);
	});
}

function withoutHeader<Value>(
	headers: Readonly<Record<string, Value>>,
	withheld: string,
): Record<string, Value> {
	return Object.fromEntries(
		Object.entries(headers).filter(([name]) => name.toLowerCase() !== withheld),
	);
}
