import { terminalSettingsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Switch } from '@orchbee/ui/components';
import { isSettingOnPage } from '@orchbee/workbench-client-protocol';
import type * as React from 'react';

import type { UserSettingsControl } from '../../../../../user-settings';
import { TERMINAL_SETTING_ENTRIES } from '../../../../constants/terminal-setting-entries';
import { useSetting } from '../../../../hooks/useSetting';
import { SettingFailure } from '../../../setting-failure/SettingFailure';
import { SettingsGroup } from '../../../settings-group/SettingsGroup';
import { SettingsRow } from '../../../settings-row/SettingsRow';

interface AgentWebPagesSettingsProps {
	readonly query: string;
	readonly userSettings: UserSettingsControl;
}

/**
 * Whether programs that use the Session, such as Agents, may open, read and operate web pages and
 * start debug connections; a person's own use of pages in a window stays either way.
 */
export function AgentWebPagesSettings({
	query,
	userSettings,
}: AgentWebPagesSettingsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const setting = useSetting(userSettings, 'agents.web_pages');
	if (!isSettingOnPage('agents.web_pages') || !setting.supported) return null;
	const heading = intl.formatMessage(terminalSettingsMessages.pageGroupWebPages);
	const label = intl.formatMessage(TERMINAL_SETTING_ENTRIES.agentWebPages.label);
	return (
		<SettingsGroup label={heading}>
			<SettingsRow
				description={intl.formatMessage(terminalSettingsMessages.pageAgentWebPagesDescription)}
				modified={setting.modified}
				query={query}
				searchTerms={[heading]}
				setting={TERMINAL_SETTING_ENTRIES.agentWebPages}
				status={<SettingFailure message={setting.failureMessage} />}
				onRestore={setting.readOnly ? undefined : setting.restore}
			>
				<Switch
					aria-label={label}
					checked={setting.value}
					disabled={setting.readOnly}
					onCheckedChange={setting.set}
				/>
			</SettingsRow>
		</SettingsGroup>
	);
}
