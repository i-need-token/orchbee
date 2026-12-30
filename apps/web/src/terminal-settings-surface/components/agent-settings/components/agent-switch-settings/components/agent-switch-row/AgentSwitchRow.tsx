import { type MessageDescriptor, useOrchbeeIntl } from '@orchbee/i18n';
import { Switch } from '@orchbee/ui/components';
import type * as React from 'react';

import type { UserSettingsControl } from '../../../../../../../user-settings';
import type { TERMINAL_SETTING_ENTRIES } from '../../../../../../constants/terminal-setting-entries';
import { useSetting } from '../../../../../../hooks/useSetting';
import { SettingFailure } from '../../../../../setting-failure/SettingFailure';
import { SettingsRow } from '../../../../../settings-row/SettingsRow';

/** A switch about what Agents do for or in the Session. */
export interface AgentSwitch {
	readonly description: MessageDescriptor;
	readonly setting: (typeof TERMINAL_SETTING_ENTRIES)[keyof typeof TERMINAL_SETTING_ENTRIES];
	readonly settingKey:
		| 'agents.plan_limits'
		| 'agents.plan_limits_auto_refresh'
		| 'agents.web_pages';
}

interface AgentSwitchRowProps extends AgentSwitch {
	/** The name of the group the row stands in, which finds it too. */
	readonly group: string;
	readonly query: string;
	readonly userSettings: UserSettingsControl;
}

export function AgentSwitchRow({
	description,
	group,
	query,
	setting,
	settingKey,
	userSettings,
}: AgentSwitchRowProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { failureMessage, modified, readOnly, restore, set, value } = useSetting(
		userSettings,
		settingKey,
	);
	return (
		<SettingsRow
			description={intl.formatMessage(description)}
			modified={modified}
			query={query}
			searchTerms={[group]}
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
	);
}
