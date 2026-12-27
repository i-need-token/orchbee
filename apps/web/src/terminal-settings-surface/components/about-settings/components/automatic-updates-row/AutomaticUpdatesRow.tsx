import { terminalSettingsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Switch } from '@orchbee/ui/components';
import { isSettingOnPage } from '@orchbee/workbench-client-protocol';
import type * as React from 'react';

import type { UserSettingsControl } from '../../../../../user-settings';
import { TERMINAL_SETTING_ENTRIES } from '../../../../constants/terminal-setting-entries';
import { useSetting } from '../../../../hooks/useSetting';
import { SettingFailure } from '../../../setting-failure/SettingFailure';
import { SettingsRow } from '../../../settings-row/SettingsRow';

interface AutomaticUpdatesRowProps {
	readonly query: string;
	readonly userSettings: UserSettingsControl;
}

/** Download updates automatically, once the settings registry marks its key for the page. */
export function AutomaticUpdatesRow({
	query,
	userSettings,
}: AutomaticUpdatesRowProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const automaticUpdates = useSetting(userSettings, 'update.automatic');
	if (!isSettingOnPage('update.automatic')) return null;
	const setting = TERMINAL_SETTING_ENTRIES.automaticUpdates;
	const label = intl.formatMessage(setting.label);
	return (
		<SettingsRow
			description={intl.formatMessage(terminalSettingsMessages.pageAutomaticDownloadDescription)}
			modified={automaticUpdates.modified}
			query={query}
			setting={setting}
			status={<SettingFailure message={automaticUpdates.failureMessage} />}
			onRestore={automaticUpdates.readOnly ? undefined : automaticUpdates.restore}
		>
			<Switch
				aria-label={label}
				checked={automaticUpdates.value}
				disabled={automaticUpdates.readOnly}
				onCheckedChange={automaticUpdates.set}
			/>
		</SettingsRow>
	);
}
