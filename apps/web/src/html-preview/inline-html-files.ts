import { markdownLinkTarget } from '../markdown-preview';

/** The address that stands in a page for the file a reference of it names; null keeps the reference. */
type HtmlFileAddress = (reference: string) => Promise<string | null>;

/** The elements that take a file into their page, by the attribute that names it. */
const REFERENCES: readonly (readonly [attribute: string, elements: string])[] = [
	['href', 'image[href], link[href][rel~="stylesheet" i]'],
	['poster', 'video[poster]'],
	['src', ':is(audio, img, input, script, source, track, video)[src]'],
];

const STYLE_IMPORT = /(@import\s+)(?:"([^"]*)"|'([^']*)')/giu;
const STYLE_REFERENCE = /\burl\(\s*(?:"([^"]*)"|'([^']*)'|([^"'()\s]+))\s*\)/giu;

/** A stylesheet's text with the addresses of the files it names in place of their names. */
export async function inlineStyleFiles(css: string, address: HtmlFileAddress): Promise<string> {
	const text = css.replace(
		STYLE_IMPORT,
		(_, rule: string, double?: string, single?: string) =>
			`${rule}url("${double ?? single ?? ''}")`,
	);
	const addresses = await Promise.all(
		[...text.matchAll(STYLE_REFERENCE)].map(([, double, single, bare]) =>
			address(double ?? single ?? bare ?? ''),
		),
	);
	let index = 0;
	return text.replace(STYLE_REFERENCE, (reference) => {
		const found = addresses[index];
		index += 1;
		return found === null || found === undefined ? reference : `url("${found}")`;
	});
}

/**
 * A page's text with the addresses of the files it names in place of their names, since the frame it
 * shows in reaches no file of the machine. What its scripts name as they run stays out of it, and so
 * does everything where the page says that its names start from an address of the web. A page that
 * names no file stands as it is written.
 */
export async function inlineHtmlFiles(html: string, address: HtmlFileAddress): Promise<string> {
	const page = new DOMParser().parseFromString(html, 'text/html');
	const base = page.querySelector('base[href]');
	if (base !== null && markdownLinkTarget(base.getAttribute('href') ?? '').kind === 'address') {
		return html;
	}
	let changed = base !== null;
	// The names are already where the page has them start from; left in, it would move its own places.
	base?.remove();
	const replacing: Promise<void>[] = [];
	for (const [attribute, elements] of REFERENCES) {
		for (const element of page.querySelectorAll(elements)) {
			const replace = async (): Promise<void> => {
				const found = await address(element.getAttribute(attribute) ?? '');
				if (found === null) return;
				element.setAttribute(attribute, found);
				changed = true;
			};
			replacing.push(replace());
		}
	}
	for (const element of page.querySelectorAll('[srcset]')) {
		if (markdownLinkTarget(element.getAttribute('srcset')?.trim() ?? '').kind !== 'path') continue;
		// The one picture its `src` names shows in place of the choice.
		element.removeAttribute('srcset');
		changed = true;
	}
	const restyle = async (css: string, set: (inlined: string) => void): Promise<void> => {
		const inlined = await inlineStyleFiles(css, address);
		if (inlined === css) return;
		set(inlined);
		changed = true;
	};
	for (const element of page.querySelectorAll('style')) {
		replacing.push(
			restyle(element.textContent, (css) => {
				element.textContent = css;
			}),
		);
	}
	for (const element of page.querySelectorAll('[style*="url(" i]')) {
		replacing.push(
			restyle(element.getAttribute('style') ?? '', (css) => element.setAttribute('style', css)),
		);
	}
	await Promise.all(replacing);
	if (!changed) return html;
	const { doctype, documentElement } = page;
	// Without its document type a page would show by the rules of old ones.
	const declared = doctype === null ? '' : new XMLSerializer().serializeToString(doctype);
	return `${declared}${documentElement.outerHTML}`;
}
