import type { IntlShape } from '@orchbee/i18n';

/** Names in a sentence. Chinese parts them by "、": its "和" would stand right against a Latin name. */
export function formatNames(intl: IntlShape, names: readonly string[]): string {
	return intl.formatList(names, {
		style: intl.locale.startsWith('zh') ? 'narrow' : 'long',
		type: 'conjunction',
	});
}
