import { ORCHBEE_LOCALES, type OrchbeeLocale } from '../locale';
import { enUSMessages, type OrchbeeMessageId, zhCNMessages } from '../locales';

/** One locale's messages. A message it lacks shows in English. */
export type OrchbeeCatalog = Readonly<Partial<Record<OrchbeeMessageId, string>>>;

// The other locales' catalogs are large, so whoever needs one registers it.
const messagesByLocale = new Map<OrchbeeLocale, Readonly<Record<string, string>>>([
	['en-US', enUSMessages],
	['zh-CN', zhCNMessages],
]);

/** Makes further locales' messages available to every provider and formatter created after it. */
export function registerOrchbeeCatalogs(
	catalogs: Readonly<Partial<Record<OrchbeeLocale, OrchbeeCatalog>>>,
): void {
	for (const locale of ORCHBEE_LOCALES) {
		const catalog = catalogs[locale];
		if (catalog !== undefined) messagesByLocale.set(locale, { ...enUSMessages, ...catalog });
	}
}

export function hasOrchbeeCatalog(locale: OrchbeeLocale): boolean {
	return messagesByLocale.has(locale);
}

/** The locale's messages, or English while its catalog is not registered. */
export function getOrchbeeMessages(locale: OrchbeeLocale): Readonly<Record<string, string>> {
	return messagesByLocale.get(locale) ?? enUSMessages;
}
