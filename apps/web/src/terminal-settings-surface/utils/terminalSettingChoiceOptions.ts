import type { IntlShape, MessageDescriptor } from '@orchbee/i18n';

import {
	TERMINAL_SETTING_CHOICES,
	type TerminalSettingChoiceKey,
	type TerminalSettingChoiceValue,
} from '../constants/terminal-setting-choices';

/** A setting's list entries named in the window's language, as its row's Select lists them. */
export function terminalSettingChoiceOptions<Key extends TerminalSettingChoiceKey>(
	intl: IntlShape,
	key: Key,
): readonly { readonly label: string; readonly value: TerminalSettingChoiceValue<Key> }[] {
	const choices: readonly {
		readonly label: MessageDescriptor;
		readonly value: TerminalSettingChoiceValue<Key>;
	}[] = TERMINAL_SETTING_CHOICES[key];
	return choices.map((choice) => ({
		label: intl.formatMessage(choice.label),
		value: choice.value,
	}));
}
