import { navigationIconMessages, useOrchbeeIntl } from '@orchbee/i18n';

import type { ColorPickerMessages } from './color-picker-messages';

/** The picker's words in the person's language: those of the icon chooser's color. */
export function useColorPickerMessages(): ColorPickerMessages {
	const intl = useOrchbeeIntl();
	const percent = (share: number): string =>
		intl.formatNumber(share, { maximumFractionDigits: 0, style: 'percent' });
	return {
		area: intl.formatMessage(navigationIconMessages.colorArea),
		areaValue: (saturation, brightness) =>
			intl.formatMessage(navigationIconMessages.colorAreaValue, {
				brightness: percent(brightness),
				saturation: percent(saturation),
			}),
		color: intl.formatMessage(navigationIconMessages.color),
		hex: intl.formatMessage(navigationIconMessages.colorHex),
		hue: intl.formatMessage(navigationIconMessages.colorHue),
		random: intl.formatMessage(navigationIconMessages.random),
	};
}
