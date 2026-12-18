import {
	createOrchbeeIntl,
	websiteHomeMessages,
	websiteShellMessages,
	type MessageDescriptor,
} from '@orchbee/i18n';

import {
	pagePath,
	type PageTheme,
	pageTheme,
	type RenderedPage,
	WEBSITE_LOCALES,
	type WebsiteLocale,
	type WebsitePage,
} from './pages';

const SITE_ORIGIN = 'https://orchbee.com';

const META: Readonly<
	Record<WebsitePage, { title: MessageDescriptor; description: MessageDescriptor }>
> = {
	home: { title: websiteHomeMessages.metaTitle, description: websiteHomeMessages.metaDescription },
};

export interface PageMetadata {
	readonly title: string;
	readonly description: string;
	readonly language: WebsiteLocale;
	/** The page's look, which its document root carries as data-theme and color-scheme. */
	readonly theme: PageTheme;
	readonly origin: string;
	/** The page's absolute address; absent on the 404 page, which has no address of its own. */
	readonly canonical: string | undefined;
	/** The page's absolute address in every language, absent on the 404 page. */
	readonly alternates: readonly { readonly language: WebsiteLocale; readonly href: string }[];
}

// The document title, description and discovery links of one page in one language.
export function getPageMetadata(locale: WebsiteLocale, page: RenderedPage): PageMetadata {
	const intl = createOrchbeeIntl(locale);
	if (page === 'not-found')
		return {
			title: intl.formatMessage(websiteShellMessages.notFoundMetaTitle),
			description: intl.formatMessage(websiteHomeMessages.metaDescription),
			language: locale,
			theme: pageTheme(page),
			origin: SITE_ORIGIN,
			canonical: undefined,
			alternates: [],
		};
	return {
		title: intl.formatMessage(META[page].title),
		description: intl.formatMessage(META[page].description),
		language: locale,
		theme: pageTheme(page),
		origin: SITE_ORIGIN,
		canonical: `${SITE_ORIGIN}${pagePath(page, locale)}`,
		alternates: WEBSITE_LOCALES.map((language) => ({
			language,
			href: `${SITE_ORIGIN}${pagePath(page, language)}`,
		})),
	};
}
