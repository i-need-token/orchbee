import { terminalSettingsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type * as React from 'react';

import {
	type MacosTerminalInputSettingsController,
	useMacosTerminalInputSettings,
} from '../../../macos-terminal-input-settings';
import type { UserSettingsControl } from '../../../user-settings';
import { TERMINAL_SETTING_ENTRIES } from '../../constants/terminal-setting-entries';
import { useSetting } from '../../hooks/useSetting';
import { SettingFailure } from '../setting-failure/SettingFailure';
import { SettingsRow } from '../settings-row/SettingsRow';
import { SettingsSelect } from '../settings-select/SettingsSelect';
import { terminalSettingChoiceOptions } from '../../utils/terminalSettingChoiceOptions';

interface MacosTerminalInputSettingsProps {
	readonly controller: MacosTerminalInputSettingsController;
	readonly query: string;
	readonly userSettings: UserSettingsControl;
}

/** Which Option keys send Alt combinations in terminals on macOS. */
export function MacosTerminalInputSettings({
	controller,
	query,
	userSettings,
}: MacosTerminalInputSettingsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const snapshot = useMacosTerminalInputSettings(controller);
	const setting = useSetting(userSettings, 'terminal.macos_option_as_alt');
	const label = intl.formatMessage(TERMINAL_SETTING_ENTRIES.optionAsAlt.label);
	return (
		<SettingsRow
			description={intl.formatMessage(terminalSettingsMessages.pageOptionAsAltDescription)}
			modified={setting.modified}
			query={query}
			setting={TERMINAL_SETTING_ENTRIES.optionAsAlt}
			status={<SettingFailure message={setting.failureMessage} />}
			onRestore={setting.readOnly ? undefined : () => controller.reset()}
		>
			<SettingsSelect
				disabled={setting.readOnly}
				label={label}
				options={terminalSettingChoiceOptions(intl, 'terminal.macos_option_as_alt')}
				value={snapshot.preferences.optionAsAlt}
				onValueChange={(value): void => {
					controller.update({ optionAsAlt: value });
				}}
			/>
		</SettingsRow>
	);
}
