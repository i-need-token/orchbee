import { ORCHBEE_LOCALES, type OrchbeeLocale } from '@orchbee/i18n';

/**
 * The site's languages, which are the product's. Each page is generated in each of them, English at
 * its path and every other under its locale, such as /zh-CN/, followed by the same path.
 */
export const WEBSITE_LOCALES = ORCHBEE_LOCALES;

export type WebsiteLocale = OrchbeeLocale;

// The site's pages, each generated in every website locale.
export const WEBSITE_PAGES = ['home'] as const;

export type WebsitePage = (typeof WEBSITE_PAGES)[number];

/** The page the build renders: one of the site's pages, or the page served for a missing address. */
export type RenderedPage = WebsitePage | 'not-found';

const PAGE_PATHS: Readonly<Record<WebsitePage, string>> = {
	home: '/',
};

/** The address of `page` in `locale`, from the site root, ending in a slash. */
export function pagePath(page: WebsitePage, locale: WebsiteLocale): string {
	return `${locale === 'en-US' ? '' : `/${locale}`}${PAGE_PATHS[page]}`;
}

/** The locale an address belongs to, whether or not the site has a page there. */
export function localeAtPath(path: string): WebsiteLocale {
	return WEBSITE_LOCALES.find((locale) => path.split('/')[1] === locale) ?? 'en-US';
}

/** The page and locale an address names, or undefined when the site has no such page. */
export function pageAtPath(path: string): { page: WebsitePage; locale: WebsiteLocale } | undefined {
	const normalized = path.replace(/index\.html$/u, '').replace(/\/?$/u, '/');
	for (const locale of WEBSITE_LOCALES)
		for (const page of WEBSITE_PAGES)
			if (pagePath(page, locale) === normalized) return { page, locale };
	return undefined;
}

/** A page's look: the home page is bright, every other page dark. Its root carries the value as data-theme. */
export type PageTheme = 'dark' | 'light';

export function pageTheme(page: RenderedPage): PageTheme {
	return page === 'home' ? 'light' : 'dark';
}
