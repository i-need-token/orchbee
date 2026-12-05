import type { IntlShape } from '@orchbee/i18n';

import type { DemoText } from './demo-program';

export function formatDemoText(text: DemoText, intl: IntlShape): string {
	return typeof text === 'string' ? text : intl.formatMessage(text.message, text.values);
}
