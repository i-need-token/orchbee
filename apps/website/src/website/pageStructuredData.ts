import { createOrchbeeIntl, websiteShellMessages } from '@orchbee/i18n';

import type { PageMetadata } from './getPageMetadata';
import type { RenderedPage } from './pages';
import { NPM_PACKAGE_URL, releasePlatforms, REPOSITORY_URL, type Release } from './release';

/** A JSON-LD document, as a page's head carries it for search engines. */
export type StructuredData = Readonly<Record<string, unknown>>;

/** The license the repository's LICENSE file grants. */
const LICENSE_URL = 'https://opensource.org/licenses/MIT';

/**
 * What search engines read about a page. The home page describes the site, Orchbee as free and
 * open source software for the platforms the release published, and the organization that makes
 * it, with its GitHub repository and its npm package; any other page is one page of the site. The
 * 404 page, which has no address of its own, has none.
 */
export function pageStructuredData(
	metadata: PageMetadata,
	page: RenderedPage,
	offered: Release,
): StructuredData | undefined {
	const { canonical, description, language, origin, title } = metadata;
	if (canonical === undefined) return undefined;
	if (page !== 'home') {
		return {
			'@context': 'https://schema.org',
			'@type': 'WebPage',
			name: title,
			url: canonical,
			inLanguage: language,
			description,
		};
	}
	const intl = createOrchbeeIntl(language);
	const platforms = releasePlatforms(offered)
		.filter(({ variants }) => variants.length > 0)
		.map(({ platform }) => intl.formatMessage(websiteShellMessages[platform.name]));
	const organization = `${origin}/#organization`;
	return {
		'@context': 'https://schema.org',
		'@graph': [
			{
				'@type': 'WebSite',
				name: 'Orchbee',
				url: canonical,
				inLanguage: language,
				description,
				publisher: { '@id': organization },
			},
			{
				'@type': 'SoftwareApplication',
				name: 'Orchbee',
				url: canonical,
				description,
				applicationCategory: 'DeveloperApplication',
				...(platforms.length === 0 ? {} : { operatingSystem: platforms.join(', ') }),
				...(offered.published ? { softwareVersion: offered.version } : {}),
				isAccessibleForFree: true,
				license: LICENSE_URL,
				offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
				publisher: { '@id': organization },
			},
			{
				'@type': 'Organization',
				'@id': organization,
				name: 'Orchbee',
				url: `${origin}/`,
				logo: `${origin}/apple-touch-icon.png`,
				sameAs: [REPOSITORY_URL, NPM_PACKAGE_URL],
			},
		],
	};
}
