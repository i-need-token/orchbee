import { type MessageDescriptor, useOrchbeeIntl } from '@orchbee/i18n';
import { Switch } from '@orchbee/ui/components';
import { isSettingOnPage } from '@orchbee/workbench-client-protocol';
import type * as React from 'react';

import type { UserSettingsControl } from '../../../../../user-settings';
import type { TERMINAL_SETTING_ENTRIES } from '../../../../constants/terminal-setting-entries';
import { useSetting } from '../../../../hooks/useSetting';
import { SettingFailure } from '../../../setting-failure/SettingFailure';
import { SettingsGroup } from '../../../settings-group/SettingsGroup';
import { SettingsRow } from '../../../settings-row/SettingsRow';

interface AgentSwitchSettingsProps {
	readonly description: MessageDescriptor;
	readonly group: MessageDescriptor;
	readonly query: string;
	readonly setting: (typeof TERMINAL_SETTING_ENTRIES)[keyof typeof TERMINAL_SETTING_ENTRIES];
	readonly settingKey: 'agents.plan_limits' | 'agents.web_pages';
	readonly userSettings: UserSettingsControl;
}

/** A group of one switch about what Agents do for or in the Session. */
export function AgentSwitchSettings({
	description,
	group,
	query,
	setting,
	settingKey,
	userSettings,
}: AgentSwitchSettingsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { failureMessage, modified, readOnly, restore, set, supported, value } = useSetting(
		userSettings,
		settingKey,
	);
	if (!isSettingOnPage(settingKey) || !supported) return null;
	const heading = intl.formatMessage(group);
	return (
		<SettingsGroup label={heading}>
			<SettingsRow
				description={intl.formatMessage(description)}
				modified={modified}
				query={query}
				searchTerms={[heading]}
				setting={setting}
				status={<SettingFailure message={failureMessage} />}
				onRestore={readOnly ? undefined : restore}
			>
				<Switch
					aria-label={intl.formatMessage(setting.label)}
					checked={value}
					disabled={readOnly}
					onCheckedChange={set}
				/>
			</SettingsRow>
		</SettingsGroup>
	);
}
