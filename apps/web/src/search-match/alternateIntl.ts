import {
	createOrchbeeIntl,
	ORCHBEE_LOCALES,
	type IntlShape,
	type OrchbeeLocale,
} from '@orchbee/i18n';

const alternates = new Map<OrchbeeLocale, IntlShape>();

/**
 * The messages of a second application language, kept once for each, so a search finds a name in
 * either language: English for every other locale, and Simplified Chinese for English.
 */
export function alternateIntl(intl: IntlShape): IntlShape {
	const locale =
		ORCHBEE_LOCALES.find((candidate) => candidate !== intl.locale) ?? ORCHBEE_LOCALES[0];
	const known = alternates.get(locale);
	if (known !== undefined) return known;
	const created = createOrchbeeIntl(locale);
	alternates.set(locale, created);
	return created;
}
