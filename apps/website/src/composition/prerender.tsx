import { OrchbeeI18nProvider, registerOrchbeeCatalogs } from '@orchbee/i18n';
import { additionalOrchbeeCatalogs } from '@orchbee/i18n/additional-locales';
import { renderToStaticMarkup } from 'react-dom/server';

import {
	getPageMetadata,
	pageStructuredData,
	release,
	Website,
	type PageMetadata,
	type Release,
	type RenderedPage,
	type StructuredData,
	type WebsiteLocale,
} from '../website';

registerOrchbeeCatalogs(additionalOrchbeeCatalogs);

// Renders one page in one language to static markup, with the metadata and the structured data its
// document head needs.
export function renderPage(
	locale: WebsiteLocale,
	page: RenderedPage,
	currentRelease: Release = release,
): PageMetadata & { markup: string; structuredData: StructuredData | undefined } {
	const metadata = getPageMetadata(locale, page);
	return {
		...metadata,
		markup: renderToStaticMarkup(
			<OrchbeeI18nProvider locale={locale}>
				<Website locale={locale} page={page} release={currentRelease} />
			</OrchbeeI18nProvider>,
		),
		structuredData: pageStructuredData(metadata, currentRelease),
	};
}
