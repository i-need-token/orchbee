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
 * What an element's name never keeps, with what stands in its place: square brackets, which mark
 * the numbers at the end, and the brackets that look like them, which become round; the quotation
 * marks a locale puts around the name, which take the form they have inside another quotation; and
 * straight double ones, which would read as its end. So a page can neither end its words early nor
 * write numbers of its own.
 */
const CONTAINED: ReadonlyMap<string, string> = new Map(
	(
		[
			['[⁅⟦', '('],
			[']⁆⟧', ')'],
			['［【〔〖〚﹇︗︹︻﹝', '（'],
			['］】〕〗〛﹈︘︺︼﹞', '）'],
			['"＂‟〝〞〟', "'"],
			['“', '‘'],
			['”', '’'],
			['„', '‚'],
			['«', '‹'],
			['»', '›'],
			['「', '『'],
			['」', '』'],
		] as const
	).flatMap(([marks, contained]) => [...marks].map((mark) => [mark, contained] as const)),
);

function containedName(name: string): string {
	return [...name].map((character) => CONTAINED.get(character) ?? character).join('');
}

/**
 * A page's address without its scheme, and a site's root without its lone `/`, as the CLI names it. A
 * URL keeps square brackets in its path as they are, so they are escaped here. A file's is its path as
 * it is, which the Agent may open and no page chooses.
 */
function shortAddress(address: string): string {
	const file = webPageFilePath(address);
	if (file !== null) return file;
	const rest = address.replace(/^https?:\/\//u, '');
	const slash = rest.indexOf('/');
	if (slash === -1) return rest;
	const path = rest.slice(slash).replaceAll('[', '%5B').replaceAll(']', '%5D');
	return path === '/' ? rest.slice(0, slash) : `${rest.slice(0, slash)}${path}`;
}

/**
 * A reference to an element picked in a page, as an Agent's input takes it, on one line. What a
 * person reads comes first: the element by its role and name, the page by its address with the
 * machine and profile its address bar names, and the element's place. What the Agent's commands take
 * comes last, in square brackets: the page's handle, and the element's number for that Agent where it
 * has one. A page writes no such brackets before them but those of an IPv6 host, as in `[::1]:5173`;
 * the names of machines and profiles are the person's own. The whole reads as in
 * `button “Log in” on localhost:5173/login @devbox · Admin (main > form > button) [content:0x6 e12]`.
 * The Agent guide explains this form in `apps/orchbee/docs/cli-agent-skill.md`.
 */
export function formatWebPageReference(
	intl: IntlShape,
	page: WebPageReferencePage,
	picked: WorkbenchWebPagePicked,
	element: number | null,
): string {
	const address = shortAddress(picked.address);
	const place = page.machine === undefined ? address : `${address} @${page.machine}`;
	const described = intl.formatMessage(webPageMessages.referenceElement, {
		name: containedName(picked.name),
		named: picked.name === '' ? 'false' : 'true',
		page: page.profile === null ? place : `${place} · ${page.profile}`,
		path: picked.path,
		role: picked.role,
	});
	const handle = `content:0x${page.contentId.replace(/^0+/u, '')}`;
	const numbers = element === null ? handle : `${handle} e${element}`;
	return `${described.replaceAll(UNTYPED, ' ')} [${numbers}]`;
}
