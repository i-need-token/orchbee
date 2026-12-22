import { resolveOrchbeeLocale } from '@orchbee/i18n';
import '@orchbee/ui/styles.css';

import { loadApplicationCatalog } from '../application-locale';
import { startTerminalIslandPreview } from './startTerminalIslandPreview';

void loadApplicationCatalog(resolveOrchbeeLocale(navigator.languages)).then(() =>
	startTerminalIslandPreview(window),
);
