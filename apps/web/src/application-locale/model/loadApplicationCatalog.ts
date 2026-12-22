import {
	hasOrchbeeCatalog,
	type OrchbeeCatalog,
	type OrchbeeLocale,
	registerOrchbeeCatalogs,
} from '@orchbee/i18n';

/** Loads each catalog that `@orchbee/i18n` does not carry itself, so a page fetches only its own. */
const CATALOGS: Readonly<Record<OrchbeeLocale, (() => Promise<OrchbeeCatalog>) | undefined>> = {
	'en-US': undefined,
	'zh-CN': undefined,
	'zh-TW': async () => (await import('@orchbee/i18n/locales/zh-TW')).zhTWMessages,
	'ja-JP': async () => (await import('@orchbee/i18n/locales/ja-JP')).jaJPMessages,
	'ko-KR': async () => (await import('@orchbee/i18n/locales/ko-KR')).koKRMessages,
	'de-DE': async () => (await import('@orchbee/i18n/locales/de-DE')).deDEMessages,
	'es-ES': async () => (await import('@orchbee/i18n/locales/es-ES')).esESMessages,
	'fr-FR': async () => (await import('@orchbee/i18n/locales/fr-FR')).frFRMessages,
	'pt-BR': async () => (await import('@orchbee/i18n/locales/pt-BR')).ptBRMessages,
	'pt-PT': async () => (await import('@orchbee/i18n/locales/pt-PT')).ptPTMessages,
};

const loads = new Map<OrchbeeLocale, Promise<void>>();

/** Makes the locale's messages available. Where that fails, the locale shows in English. */
export function loadApplicationCatalog(locale: OrchbeeLocale): Promise<void> {
	const known = loads.get(locale);
	if (known !== undefined) return known;
	const load = loadCatalog(locale);
	loads.set(locale, load);
	return load;
}

async function loadCatalog(locale: OrchbeeLocale): Promise<void> {
	if (hasOrchbeeCatalog(locale)) return;
	const catalog = await CATALOGS[locale]?.().catch(() => undefined);
	registerOrchbeeCatalogs({ [locale]: catalog ?? {} });
}
