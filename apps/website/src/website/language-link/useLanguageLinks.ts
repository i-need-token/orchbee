import {
	type MessageDescriptor,
	terminalSettingsMessages as settingsMessages,
	useOrchbeeIntl,
} from '@orchbee/i18n';

import { pagePath, type RenderedPage, WEBSITE_LOCALES, type WebsiteLocale } from '../pages';

// Each language's own name, as the product's language setting lists it.
const NAMES: Readonly<Record<WebsiteLocale, MessageDescriptor>> = {
	'en-US': settingsMessages.languageEnglish,
	'zh-CN': settingsMessages.languageSimplifiedChinese,
	'zh-TW': settingsMessages.languageTraditionalChinese,
	'ja-JP': settingsMessages.languageJapanese,
	'ko-KR': settingsMessages.languageKorean,
	'de-DE': settingsMessages.languageGerman,
	'es-ES': settingsMessages.languageSpanish,
	'fr-FR': settingsMessages.languageFrench,
	'pt-BR': settingsMessages.languageBrazilianPortuguese,
	'pt-PT': settingsMessages.languageEuropeanPortuguese,
};

interface LanguageLink {
	readonly href: string;
	readonly locale: WebsiteLocale;
	/** The language's name in that language. */
	readonly name: string;
	/** The page is in this language, which its link says with aria-current. */
	readonly current: boolean;
}

// The links to the same page in every language of the site; the 404 page leads to each language's
// home page. Their owner renders each <a> with `href`, with `hrefLang` and `lang` set to `locale`, and
// with a data-language-link attribute, which `activateLanguageLinks` uses to keep the visitor's section
// on the way.
export function useLanguageLinks(
	current: WebsiteLocale,
	page: RenderedPage,
): readonly LanguageLink[] {
	const { formatMessage: t } = useOrchbeeIntl();
	return WEBSITE_LOCALES.map((locale) => ({
		href: pagePath(page === 'not-found' ? 'home' : page, locale),
		locale,
		name: t(NAMES[locale]),
		current: locale === current,
	}));
}
