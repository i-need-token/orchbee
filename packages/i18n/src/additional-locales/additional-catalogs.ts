import type { OrchbeeLocale } from '../locale';
import {
	deDEMessages,
	esESMessages,
	frFRMessages,
	jaJPMessages,
	koKRMessages,
	ptBRMessages,
	ptPTMessages,
	zhTWMessages,
} from '../locales';
import type { OrchbeeCatalog } from '../runtime';

/**
 * Every catalog the root entry leaves out, for a program that reads them from its own disk and may
 * need one before it can wait, such as Desktop's Main. A page loads each from its own entry.
 */
export const additionalOrchbeeCatalogs: Readonly<
	Record<Exclude<OrchbeeLocale, 'en-US' | 'zh-CN'>, OrchbeeCatalog>
> = {
	'zh-TW': zhTWMessages,
	'ja-JP': jaJPMessages,
	'ko-KR': koKRMessages,
	'de-DE': deDEMessages,
	'es-ES': esESMessages,
	'fr-FR': frFRMessages,
	'pt-BR': ptBRMessages,
	'pt-PT': ptPTMessages,
};
