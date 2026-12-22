import { resolveOrchbeeLocale } from '@orchbee/i18n';
import '@orchbee/ui/styles.css';

import { loadApplicationCatalog } from '../application-locale';
import { startConversationPreview } from './startConversationPreview';

void loadApplicationCatalog(resolveOrchbeeLocale(navigator.languages)).then(() =>
	startConversationPreview(window),
);
