import type { BeforeSendResponse, Certificate, HeadersReceivedResponse } from 'electron';
import { describe, expect, it, vi } from 'vitest';

import { withholdPageCredentials, type DesktopPageRequests } from '../withholdPageCredentials';

type WebRequest = DesktopPageRequests['session']['webRequest'];
type Listener<Event extends keyof WebRequest> = Parameters<WebRequest[Event]>[1];

const PAGE = 1;

/** A page with the policy in place, and what its servers are sent and tell it. */
function openPage() {
	let beforeSendHeaders: Listener<'onBeforeSendHeaders'> | undefined;
	let headersReceived: Listener<'onHeadersReceived'> | undefined;
	let selectCertificate: Parameters<DesktopPageRequests['on']>[1] | undefined;
	withholdPageCredentials({
		on: (_event, listener) => {
			selectCertificate = listener;
		},
		session: {
			webRequest: {
				onBeforeSendHeaders: (_filter, listener) => {
					beforeSendHeaders = listener;
				},
				onHeadersReceived: (_filter, listener) => {
					headersReceived = listener;
				},
			},
		},
	});
	return {
		/** The headers a request is sent with. */
		sent: (requestHeaders: Record<string, string>, webContentsId?: number) => {
			const answer = vi.fn<(response: BeforeSendResponse) => void>();
			beforeSendHeaders?.({ requestHeaders, webContentsId }, answer);
			return answer.mock.calls[0]?.[0].requestHeaders;
		},
		/** The headers a response is taken with. */
		taken: (responseHeaders: Record<string, string[]>, webContentsId?: number) => {
			const answer = vi.fn<(response: HeadersReceivedResponse) => void>();
			headersReceived?.({ responseHeaders, webContentsId }, answer);
			return answer.mock.calls[0]?.[0].responseHeaders ?? responseHeaders;
		},
		/** What a server that asks for a client certificate is answered. */
		certificate: () => {
			const preventDefault = vi.fn<() => void>();
			const answer = vi.fn<(certificate: Certificate) => void>();
			selectCertificate?.({ preventDefault }, 'https://images.example', [], answer);
			return {
				answers: answer.mock.calls,
				chosenByElectron: preventDefault.mock.calls.length === 0,
			};
		},
	};
}

describe('withholdPageCredentials', () => {
	it('sends no cookie with what a page requests, and everything else', () => {
		const page = openPage();
		expect(page.sent({ Accept: 'image/*', Cookie: 'reader=1', cookie: 'reader=2' }, PAGE)).toEqual({
			Accept: 'image/*',
		});
	});

	it('keeps no cookie from what a page is sent, and everything else', () => {
		const page = openPage();
		const headers = {
			'Set-Cookie': ['reader=1'],
			'content-type': ['image/png'],
			'set-cookie': ['a=2'],
		};
		expect(page.taken(headers, PAGE)).toEqual({ 'content-type': ['image/png'] });
	});

	it('leaves what this process requests as it is', () => {
		const page = openPage();
		expect(page.sent({ Cookie: 'session=1' })).toEqual({ Cookie: 'session=1' });
		expect(page.taken({ 'Set-Cookie': ['session=1'] })).toEqual({ 'Set-Cookie': ['session=1'] });
	});

	it('gives a server that asks for a client certificate none', () => {
		expect(openPage().certificate()).toEqual({ answers: [[null]], chosenByElectron: false });
	});
});
