import { webPageMessages } from '@orchbee/i18n';
import { clipboard, type ContextMenuParams } from 'electron';

import type { ContextMenuRows, WindowContextMenus } from '../context-menus';
import type { PageSurface } from './PageSurface';

/** Where a page's menu opens the address of a link or an image. */
export interface PageMenuAddresses {
	/** In a new Tab beside the page; null where the page stands in no Tab, as the Peek's. */
	readonly openInNewTab: ((url: string) => void) | null;
	readonly openInSystemBrowser: (url: string) => void;
	/** Whether this computer's browser reaches the same place at the address as the page does. */
	readonly reachableHere: (url: string) => boolean;
}

function isWebAddress(address: string): boolean {
	return /^https?:/u.test(address);
}

/**
 * What a right click in a page offers, as a browser does: for the link, the image or the text it was
 * on, else for the page itself, and always to inspect what is there.
 */
export function pageMenuRows(
	menus: Pick<WindowContextMenus, 'row' | 'textRows'>,
	surface: PageSurface,
	params: ContextMenuParams,
	{ openInNewTab, openInSystemBrowser, reachableHere }: PageMenuAddresses,
): readonly ContextMenuRows[] {
	const { hasImageContents, linkURL, srcURL, x, y } = params;
	const newTab = (label: typeof webPageMessages.openLinkInNewTab, url: string): ContextMenuRows =>
		openInNewTab === null ? [] : [menus.row(label, () => openInNewTab(url))];
	const link = isWebAddress(linkURL)
		? [
				...newTab(webPageMessages.openLinkInNewTab, linkURL),
				menus.row(webPageMessages.openLinkInSystemBrowser, () => openInSystemBrowser(linkURL), {
					enabled: reachableHere(linkURL),
				}),
				menus.row(webPageMessages.copyLink, () => clipboard.writeText(linkURL)),
			]
		: [];
	const image = hasImageContents
		? [
				...(isWebAddress(srcURL) ? newTab(webPageMessages.openImageInNewTab, srcURL) : []),
				menus.row(webPageMessages.copyImage, () => surface.contents.copyImageAt(x, y)),
				...(isWebAddress(srcURL)
					? [menus.row(webPageMessages.copyImageUrl, () => clipboard.writeText(srcURL))]
					: []),
			]
		: [];
	const text = menus.textRows(surface.contents, params);
	const page =
		link.length + image.length + text.length > 0
			? []
			: [
					menus.row(webPageMessages.goBack, () => surface.navigate({ kind: 'back' }), {
						enabled: surface.canGoBack,
					}),
					menus.row(webPageMessages.goForward, () => surface.navigate({ kind: 'forward' }), {
						enabled: surface.canGoForward,
					}),
					menus.row(webPageMessages.reload, () => surface.navigate({ kind: 'reload' })),
				];
	return [
		link,
		image,
		text,
		page,
		[menus.row(webPageMessages.inspect, () => surface.inspect(x, y))],
	];
}
