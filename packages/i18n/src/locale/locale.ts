export const ORCHBEE_LOCALES = [
	'en-US',
	'zh-CN',
	'zh-TW',
	'ja-JP',
	'ko-KR',
	'de-DE',
	'es-ES',
	'fr-FR',
	'pt-BR',
	'pt-PT',
] as const;
export const DEFAULT_ORCHBEE_LOCALE = 'en-US';

export type OrchbeeLocale = (typeof ORCHBEE_LOCALES)[number];
type OrchbeeTextDirection = 'ltr' | 'rtl';

const SIMPLIFIED_CHINESE_REGIONS = new Set(['CN', 'SG']);
const TRADITIONAL_CHINESE_REGIONS = new Set(['HK', 'MO', 'TW']);
const ORCHBEE_TEXT_DIRECTIONS = {
	'en-US': 'ltr',
	'zh-CN': 'ltr',
	'zh-TW': 'ltr',
	'ja-JP': 'ltr',
	'ko-KR': 'ltr',
	'de-DE': 'ltr',
	'es-ES': 'ltr',
	'fr-FR': 'ltr',
	'pt-BR': 'ltr',
	'pt-PT': 'ltr',
} satisfies Readonly<Record<OrchbeeLocale, OrchbeeTextDirection>>;

/** Languages that ship one locale, which every variant of the language selects. */
const SINGLE_LOCALE_LANGUAGES: Readonly<Record<string, OrchbeeLocale>> = {
	de: 'de-DE',
	en: 'en-US',
	es: 'es-ES',
	fr: 'fr-FR',
	ja: 'ja-JP',
	ko: 'ko-KR',
};

function normalizeChinese(parsedLocale: Intl.Locale): OrchbeeLocale | undefined {
	if (parsedLocale.script === 'Hant') return 'zh-TW';
	if (parsedLocale.script === 'Hans') return 'zh-CN';
	if (parsedLocale.region === undefined) return 'zh-CN';
	if (TRADITIONAL_CHINESE_REGIONS.has(parsedLocale.region)) return 'zh-TW';
	if (SIMPLIFIED_CHINESE_REGIONS.has(parsedLocale.region)) return 'zh-CN';
	return undefined;
}

function normalizeLocale(locale: string): OrchbeeLocale | undefined {
	let parsedLocale: Intl.Locale;
	try {
		parsedLocale = new Intl.Locale(locale);
	} catch {
		return undefined;
	}

	const singleLocale = SINGLE_LOCALE_LANGUAGES[parsedLocale.language];
	if (singleLocale !== undefined) return singleLocale;
	if (parsedLocale.language === 'zh') return normalizeChinese(parsedLocale);
	if (parsedLocale.language === 'pt') {
		return parsedLocale.region === undefined || parsedLocale.region === 'BR' ? 'pt-BR' : 'pt-PT';
	}
	return undefined;
}

export function resolveOrchbeeLocale(preferredLocales: readonly string[]): OrchbeeLocale {
	for (const preferredLocale of preferredLocales) {
		const locale = normalizeLocale(preferredLocale);
		if (locale !== undefined) return locale;
	}
	return DEFAULT_ORCHBEE_LOCALE;
}

export function getOrchbeeTextDirection(locale: OrchbeeLocale): OrchbeeTextDirection {
	return ORCHBEE_TEXT_DIRECTIONS[locale];
}
