import { webPageMessages } from '@orchbee/i18n';
import { clipboard, type ContextMenuParams } from 'electron';

import type { ContextMenuRows, WindowContextMenus } from '../context-menus';
import type { PageSurface } from './PageSurface';

/** Where a page's menu opens the address of a link or an image. */
export interface PageMenuAddresses {
	/** In a new Tab beside the page. */
	readonly openInNewTab: (url: string) => void;
	readonly openInSystemBrowser: (url: string) => void;
	/** Whether this computer's browser reaches the same place at the address as the page does. */
	readonly reachableHere: (url: string) => boolean;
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
	const opens = (address: string): boolean =>
		/^https?:/u.test(address) || surface.linked(address) !== undefined;
	const link = opens(linkURL)
		? [
				menus.row(webPageMessages.openLinkInNewTab, () => openInNewTab(linkURL)),
				menus.row(webPageMessages.openLinkInSystemBrowser, () => openInSystemBrowser(linkURL), {
					enabled: reachableHere(linkURL),
				}),
				menus.row(webPageMessages.copyLink, () => clipboard.writeText(linkURL)),
			]
		: [];
	const image = hasImageContents
		? [
				...(opens(srcURL)
					? [menus.row(webPageMessages.openImageInNewTab, () => openInNewTab(srcURL))]
					: []),
				menus.row(webPageMessages.copyImage, () => surface.contents.copyImageAt(x, y)),
				...(opens(srcURL)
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
