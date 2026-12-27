import { terminalSettingsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Input, Switch } from '@orchbee/ui/components';
import { isQuotaResumePrompt } from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import type { UserSettingsControl } from '../../../../../user-settings';
import { TERMINAL_SETTING_ENTRIES } from '../../../../constants/terminal-setting-entries';
import { useSetting } from '../../../../hooks/useSetting';
import { useSettingDraft } from '../../../../hooks/useSettingDraft';
import { SettingFailure } from '../../../setting-failure/SettingFailure';
import { SettingsGroup } from '../../../settings-group/SettingsGroup';
import { SettingsRow } from '../../../settings-row/SettingsRow';

interface QuotaResumeSettingsProps {
	readonly query: string;
	readonly userSettings: UserSettingsControl;
}

export function QuotaResumeSettings({
	query,
	userSettings,
}: QuotaResumeSettingsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const enabled = useSetting(userSettings, 'agents.quota_resume.enabled');
	const prompt = useSetting(userSettings, 'agents.quota_resume.prompt');
	const editor = useSettingDraft(prompt.value, prompt.failure);
	const [checkedDraft, setCheckedDraft] = React.useState(false);
	const invalid = checkedDraft && !isQuotaResumePrompt(editor.draft);
	if (!enabled.supported || !prompt.supported) return null;

	const heading = intl.formatMessage(terminalSettingsMessages.pageQuotaResumeGroup);
	const description = intl.formatMessage(terminalSettingsMessages.pageQuotaResumeDescription);
	const enabledLabel = intl.formatMessage(TERMINAL_SETTING_ENTRIES.quotaResumeEnabled.label);
	const promptLabel = intl.formatMessage(TERMINAL_SETTING_ENTRIES.quotaResumePrompt.label);
	const commit = (): void => {
		if (prompt.readOnly) return;
		setCheckedDraft(true);
		if (editor.draft !== prompt.value && isQuotaResumePrompt(editor.draft)) {
			prompt.set(editor.draft);
		}
	};
	return (
		<SettingsGroup description={description} label={heading}>
			<SettingsRow
				modified={enabled.modified}
				query={query}
				searchTerms={[heading, description]}
				setting={TERMINAL_SETTING_ENTRIES.quotaResumeEnabled}
				status={<SettingFailure message={enabled.failureMessage} />}
				onRestore={enabled.readOnly ? undefined : enabled.restore}
			>
				<Switch
					aria-label={enabledLabel}
					checked={enabled.value}
					disabled={enabled.readOnly}
					onCheckedChange={enabled.set}
				/>
			</SettingsRow>
			<SettingsRow
				description={intl.formatMessage(terminalSettingsMessages.pageQuotaResumePromptDescription)}
				modified={prompt.modified}
				query={query}
				searchTerms={[heading, description]}
				setting={TERMINAL_SETTING_ENTRIES.quotaResumePrompt}
				status={
					<SettingFailure
						message={
							invalid
								? intl.formatMessage(terminalSettingsMessages.pageQuotaResumePromptInvalid)
								: prompt.failureMessage
						}
					/>
				}
				onRestore={
					prompt.readOnly
						? undefined
						: () => {
								editor.change(prompt.value);
								setCheckedDraft(false);
								prompt.restore();
							}
				}
			>
				<Input
					aria-invalid={invalid}
					aria-label={promptLabel}
					readOnly={prompt.readOnly}
					size='sm'
					value={editor.draft}
					onBlur={(event) => {
						// Moving to this row's Restore discards the draft instead of saving it first.
						const next = event.relatedTarget;
						const row = event.currentTarget.closest('[data-settings-row]');
						if (next instanceof HTMLButtonElement && row?.contains(next) === true) return;
						commit();
					}}
					onChange={(event) => {
						editor.change(event.currentTarget.value);
						setCheckedDraft(false);
					}}
					onKeyDown={(event) => {
						if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
						event.preventDefault();
						commit();
					}}
				/>
			</SettingsRow>
		</SettingsGroup>
	);
}
