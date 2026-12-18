import type { OrchbeeLocale } from '../locale';
import {
	deDEMessages,
	enUSMessages,
	esESMessages,
	frFRMessages,
	jaJPMessages,
	koKRMessages,
	ptBRMessages,
	ptPTMessages,
	zhCNMessages,
	zhTWMessages,
} from '../locales';

const messagesByLocale = {
	'en-US': enUSMessages,
	'zh-CN': zhCNMessages,
	'zh-TW': zhTWMessages,
	'ja-JP': jaJPMessages,
	'ko-KR': koKRMessages,
	'de-DE': deDEMessages,
	'es-ES': esESMessages,
	'fr-FR': frFRMessages,
	'pt-BR': ptBRMessages,
	'pt-PT': ptPTMessages,
} satisfies Readonly<Record<OrchbeeLocale, Readonly<Record<string, string>>>>;

export function getOrchbeeMessages(locale: OrchbeeLocale): Readonly<Record<string, string>> {
	return messagesByLocale[locale];
}
