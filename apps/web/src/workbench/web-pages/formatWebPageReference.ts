import { webPageMessages, type IntlShape } from '@orchbee/i18n';

import type { WorkbenchWebPagePicked } from '../types/workbench-web-pages';
import { webPageFilePath } from './webPageFilePath';

/** What a reference names its page by, besides the page's address. */
interface WebPageReferencePage {
	readonly contentId: string;
	/** The machine the page's address bar names; absent where it names none. */
	readonly machine: string | undefined;
	/** The profile the page's address bar names; null for the Default one. */
	readonly profile: string | null;
}

/** What would end the line or press a key of its own in an Agent's input. */
const UNTYPED = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]+/gu;

/**
 * A page's address without its scheme, and a site's root without its lone `/`, as the CLI names it; a
 * file's as its path.
 */
function shortAddress(address: string): string {
	const path = webPageFilePath(address);
	if (path !== null) return path;
	const rest = address.replace(/^https?:\/\//u, '');
	const slash = rest.indexOf('/');
	return slash === rest.length - 1 ? rest.slice(0, slash) : rest;
}

/**
 * A reference to an element picked in a page, as an Agent's input takes it, on one line: the page
 * by its handle, its address with the machine and profile its address bar names, and the element's
 * number for that Agent where it has one, then the element by its role, name and place, as in
 * `[content:0x6 · localhost:5173/login @devbox · Admin · e12] button “Log in” (main > form > button)`.
 */
export function formatWebPageReference(
	intl: IntlShape,
	page: WebPageReferencePage,
	picked: WorkbenchWebPagePicked,
	element: number | null,
): string {
	const address = shortAddress(picked.address);
	const head = [
		`content:0x${page.contentId.replace(/^0+/u, '')}`,
		page.machine === undefined ? address : `${address} @${page.machine}`,
		...(page.profile === null ? [] : [page.profile]),
		...(element === null ? [] : [`e${element}`]),
	].join(' · ');
	const described = intl.formatMessage(webPageMessages.referenceElement, {
		name: picked.name,
		named: picked.name === '' ? 'false' : 'true',
		path: picked.path,
		role: picked.role,
	});
	return `[${head}] ${described}`.replaceAll(UNTYPED, ' ');
}
