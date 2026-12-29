import { readWrittenFile } from './web-page-file-address';
import { webPageFilePath } from './webPageFilePath';

/** What the address field's text opens: an address, nothing for blank text, or nothing a page shows. */
type WebPageAddressInput =
	| { readonly kind: 'empty' }
	| { readonly kind: 'invalid' }
	| { readonly kind: 'open'; readonly url: string };

const EMPTY: WebPageAddressInput = { kind: 'empty' };
const INVALID: WebPageAddressInput = { kind: 'invalid' };

/** The longest address a page's content keeps, in bytes. */
const MAXIMUM_ADDRESS_BYTES = 8192;

/** A scheme written out, as `http://` or `mailto:` is; a host and port, as `localhost:5173`, is not. */
const WRITTEN_SCHEME = /^([a-z][a-z\d+.-]*):(?:\/\/|(?!\d))/iu;

/** Hosts a development server answers on, which speak plain HTTP. */
function speaksPlainHttp(hostname: string): boolean {
	return (
		hostname === 'localhost' ||
		hostname.endsWith('.localhost') ||
		hostname.endsWith('.local') ||
		hostname.startsWith('[') ||
		/^\d{1,3}(?:\.\d{1,3}){3}$/u.test(hostname) ||
		!hostname.includes('.')
	);
}

function opened(candidate: string): WebPageAddressInput {
	let url: URL;
	try {
		url = new URL(candidate);
	} catch {
		return INVALID;
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') return INVALID;
	if (url.hostname === '' || !/^[!-~]+$/u.test(url.href)) return INVALID;
	if (new TextEncoder().encode(url.href).byteLength > MAXIMUM_ADDRESS_BYTES) return INVALID;
	return { kind: 'open', url: url.href };
}

/**
 * Reads the address field as a browser's does, for the pages a developer opens most: a port alone
 * opens this machine's development server on it, an address with http or https opens as written, and
 * a bare host gets http when a development server would answer on it, as `localhost`, an IP address,
 * a one-word name or a `.local` name does, and https otherwise. With `files`, an address with file or
 * an absolute path opens that file of the page's machine. Any other text with spaces, another scheme,
 * or no address at all opens nothing.
 */
export function resolveWebPageAddressInput(text: string, files: boolean): WebPageAddressInput {
	const trimmed = text.trim();
	if (trimmed === '') return EMPTY;
	const file = files ? readWrittenFile(trimmed) : null;
	if (file !== null) return file.url === null ? INVALID : { kind: 'open', url: file.url };
	if (/\s/u.test(trimmed)) return INVALID;
	if (/^\d{1,5}$/u.test(trimmed)) {
		const port = Number(trimmed);
		return port >= 1 && port <= 65_535 ? opened(`http://localhost:${port}/`) : INVALID;
	}
	const scheme = WRITTEN_SCHEME.exec(trimmed)?.[1]?.toLowerCase();
	if (scheme !== undefined)
		return scheme === 'http' || scheme === 'https' ? opened(trimmed) : INVALID;
	let hostname: string;
	try {
		hostname = new URL(`http://${trimmed}`).hostname;
	} catch {
		return INVALID;
	}
	return opened(`${speaksPlainHttp(hostname) ? 'http' : 'https'}://${trimmed}`);
}

/**
 * An address as a person would type it, which the field shows while nobody is in it: without the
 * scheme the field would add by itself, and without the lone `/` of a site's root. An address that
 * would then open another one, as a site on plain http does, is shown whole. A file shows as its path.
 */
export function writeWebPageAddressInput(url: string): string {
	const path = webPageFilePath(url);
	if (path !== null) return `${path}${/[?#].*$/u.exec(url)?.[0] ?? ''}`;
	const typed = url.replace(/^https?:\/\//u, '').replace(/^([^/?#]+)\/$/u, '$1');
	const input = resolveWebPageAddressInput(typed, false);
	return input.kind === 'open' && input.url === url ? typed : url;
}
