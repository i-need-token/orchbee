import { type MessageDescriptor, useOrchbeeIntl } from '@orchbee/i18n';
import { isSettingOnPage } from '@orchbee/workbench-client-protocol';
import type * as React from 'react';

import type { UserSettingsControl } from '../../../../../user-settings';
import { useUserSettings } from '../../../../hooks/useUserSettings';
import { SettingsGroup } from '../../../settings-group/SettingsGroup';
import { type AgentSwitch, AgentSwitchRow } from './components/agent-switch-row/AgentSwitchRow';

interface AgentSwitchSettingsProps {
	readonly group: MessageDescriptor;
	readonly query: string;
	readonly switches: readonly AgentSwitch[];
	readonly userSettings: UserSettingsControl;
}

/** A group of switches about what Agents do for or in the Session, each while its key is published. */
export function AgentSwitchSettings({
	group,
	query,
	switches,
	userSettings,
}: AgentSwitchSettingsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { snapshot } = useUserSettings(userSettings);
	const shown = switches.filter(
		({ settingKey }) =>
			isSettingOnPage(settingKey) &&
			snapshot !== null &&
			Object.hasOwn(snapshot.values, settingKey),
	);
	if (shown.length === 0) return null;
	const heading = intl.formatMessage(group);
	return (
		<SettingsGroup label={heading}>
			{shown.map(({ description, setting, settingKey }) => (
				<AgentSwitchRow
					key={settingKey}
					description={description}
					group={heading}
					query={query}
					setting={setting}
					settingKey={settingKey}
					userSettings={userSettings}
				/>
			))}
		</SettingsGroup>
	);
}
