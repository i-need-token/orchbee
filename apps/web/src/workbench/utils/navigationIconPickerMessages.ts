import {
	navigationIconMessages,
	navigationIconSymbolMessages,
	type IntlShape,
} from '@orchbee/i18n';

import type { NavigationIconPickerMessages } from '../../navigation-icon-picker';

/** The words of the chooser of a Project's or Workspace's icon, in the person's language. */
export function navigationIconPickerMessages(intl: IntlShape): NavigationIconPickerMessages {
	const percent = (share: number): string =>
		intl.formatNumber(share, { maximumFractionDigits: 0, style: 'percent' });
	return {
		color: intl.formatMessage(navigationIconMessages.color),
		colorArea: intl.formatMessage(navigationIconMessages.colorArea),
		colorAreaValue: (saturation, brightness) =>
			intl.formatMessage(navigationIconMessages.colorAreaValue, {
				brightness: percent(brightness),
				saturation: percent(saturation),
			}),
		colorHex: intl.formatMessage(navigationIconMessages.colorHex),
		colorHue: intl.formatMessage(navigationIconMessages.colorHue),
		imageChoose: intl.formatMessage(navigationIconMessages.imageChoose),
		imageFailed: intl.formatMessage(navigationIconMessages.imageFailed),
		imageTab: intl.formatMessage(navigationIconMessages.tabImage),
		random: intl.formatMessage(navigationIconMessages.random),
		shapeName: (number) => intl.formatMessage(navigationIconMessages.shape, { number }),
		shapesTab: intl.formatMessage(navigationIconMessages.tabShapes),
		symbolName: (symbol) => intl.formatMessage(navigationIconSymbolMessages[symbol]),
		symbolsNone: intl.formatMessage(navigationIconMessages.symbolsNone),
		symbolsSearch: intl.formatMessage(navigationIconMessages.symbolsSearch),
		symbolsTab: intl.formatMessage(navigationIconMessages.tabSymbols),
		textLabel: intl.formatMessage(navigationIconMessages.textLabel),
		textTab: intl.formatMessage(navigationIconMessages.tabText),
		title: (name) => intl.formatMessage(navigationIconMessages.title, { name }),
	};
}
