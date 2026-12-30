import { agentObservationMessages, terminalSettingsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type * as React from 'react';

import { readSetting, type UserSettingsControl } from '../../../user-settings';
import { TERMINAL_SETTING_ENTRIES } from '../../constants/terminal-setting-entries';
import { useUserSettings } from '../../hooks/useUserSettings';
import type { AgentLaunchCatalogSource } from '../../types/terminal-settings-surface';
import { SettingsGroup } from '../settings-group/SettingsGroup';

import styles from './AgentSettings.module.css';
import { AgentConfirmationRow } from './components/agent-confirmation-row/AgentConfirmationRow';
import { AgentLaunchSettings } from './components/agent-launch-settings/AgentLaunchSettings';
import { AgentSwitchSettings } from './components/agent-switch-settings/AgentSwitchSettings';
import { QuotaResumeSettings } from './components/quota-resume-settings/QuotaResumeSettings';

interface AgentSettingsProps {
	readonly catalog?: AgentLaunchCatalogSource | undefined;
	readonly query: string;
	/** Opens the page where more Agents are requested; absent where no external browser is wired. */
	readonly requestAgent?: (() => void) | undefined;
	readonly userSettings: UserSettingsControl;
	/** Whether the Session serves web pages, whose switch for Agents shows only then. */
	readonly webPagesOffered: boolean;
}

/** The Agent types Orchbee can answer routine confirmations for, each with its saved switch. */
const CONFIRMATIONS = [
	{
		label: agentObservationMessages.providerClaudeCode,
		providerId: 'claude-code',
		settingId: 'agents.auto-allow.claude',
		settingKey: 'agents.auto_allow.claude',
	},
	{
		label: agentObservationMessages.providerCodex,
		providerId: 'codex',
		settingId: 'agents.auto-allow.codex',
		settingKey: 'agents.auto_allow.codex',
	},
	{
		label: agentObservationMessages.providerGeminiCli,
		providerId: 'gemini',
		settingId: 'agents.auto-allow.gemini',
		settingKey: 'agents.auto_allow.gemini',
	},
	{
		label: agentObservationMessages.providerOpenCode,
		providerId: 'opencode',
		settingId: 'agents.auto-allow.opencode',
		settingKey: 'agents.auto_allow.opencode',
	},
] as const;

/** The switch for all that Orchbee does with the limits of Agents' plans. */
const PLAN_LIMITS = {
	description: terminalSettingsMessages.pageAgentPlanLimitsDescription,
	setting: TERMINAL_SETTING_ENTRIES.agentPlanLimits,
	settingKey: 'agents.plan_limits',
} as const;
/** What the clock does with them, which matters only while the one above is on. */
const PLAN_LIMITS_AUTO_REFRESH = {
	description: terminalSettingsMessages.pageAgentPlanLimitsAutoRefreshDescription,
	setting: TERMINAL_SETTING_ENTRIES.agentPlanLimitsAutoRefresh,
	settingKey: 'agents.plan_limits_auto_refresh',
} as const;
const WEB_PAGES = {
	description: terminalSettingsMessages.pageAgentWebPagesDescription,
	setting: TERMINAL_SETTING_ENTRIES.agentWebPages,
	settingKey: 'agents.web_pages',
} as const;

/**
 * Agent confirmation, quota resume, plan limit, web page and launch settings. A switch shows only while the
 * Server publishes its key, as an older Session's Server does not, and the group only with one.
 */
export function AgentSettings({
	catalog,
	query,
	requestAgent,
	userSettings,
	webPagesOffered,
}: AgentSettingsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { snapshot } = useUserSettings(userSettings);
	const confirmations = CONFIRMATIONS.filter(
		(confirmation) => snapshot !== null && Object.hasOwn(snapshot.values, confirmation.settingKey),
	);
	const request = intl.formatMessage(terminalSettingsMessages.pageAgentConfirmationsRequest);
	return (
		<>
			{confirmations.length === 0 ? null : (
				<SettingsGroup
					description={intl.formatMessage(
						terminalSettingsMessages.pageAgentConfirmationsDescription,
					)}
					label={intl.formatMessage(terminalSettingsMessages.pageGroupAgentConfirmations)}
					note={
						requestAgent === undefined ? (
							request
						) : (
							<span className={styles['request']}>
								<Button
									data-agent-request
									size='xs'
									type='button'
									variant='link'
									onClick={requestAgent}
								>
									{request}
								</Button>
							</span>
						)
					}
				>
					{confirmations.map((confirmation) => (
						<AgentConfirmationRow
							key={confirmation.settingKey}
							label={intl.formatMessage(confirmation.label)}
							query={query}
							providerId={confirmation.providerId}
							settingId={confirmation.settingId}
							settingKey={confirmation.settingKey}
							userSettings={userSettings}
						/>
					))}
				</SettingsGroup>
			)}
			<QuotaResumeSettings query={query} userSettings={userSettings} />
			<AgentSwitchSettings
				group={terminalSettingsMessages.pageGroupPlanLimits}
				query={query}
				switches={
					readSetting(snapshot, 'agents.plan_limits')
						? [PLAN_LIMITS, PLAN_LIMITS_AUTO_REFRESH]
						: [PLAN_LIMITS]
				}
				userSettings={userSettings}
			/>
			{/* A person's own use of pages in a window stays either way. */}
			{webPagesOffered ? (
				<AgentSwitchSettings
					group={terminalSettingsMessages.pageGroupWebPages}
					query={query}
					switches={[WEB_PAGES]}
					userSettings={userSettings}
				/>
			) : null}
			{/* Last, since it lists every Agent and would push the switches above out of view. */}
			<AgentLaunchSettings catalog={catalog} query={query} userSettings={userSettings} />
		</>
	);
}
