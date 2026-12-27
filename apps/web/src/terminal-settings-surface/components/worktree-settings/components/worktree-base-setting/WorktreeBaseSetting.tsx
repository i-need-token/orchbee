import { terminalSettingsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Input } from '@orchbee/ui/components';
import { WorktreeReferenceSchema } from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import type { UserSettingsControl } from '../../../../../user-settings';
import { TERMINAL_SETTING_ENTRIES } from '../../../../constants/terminal-setting-entries';
import { useSetting } from '../../../../hooks/useSetting';
import { useSettingDraft } from '../../../../hooks/useSettingDraft';
import { SettingFailure } from '../../../setting-failure/SettingFailure';
import { SettingsGroup } from '../../../settings-group/SettingsGroup';
import { SettingsRow } from '../../../settings-row/SettingsRow';
import styles from './WorktreeBaseSetting.module.css';

interface WorktreeBaseSettingProps {
	readonly query: string;
	readonly userSettings: UserSettingsControl;
}

/** Where a new worktree's branch starts when its create names no base; blank means `HEAD`. */
export function WorktreeBaseSetting({
	query,
	userSettings,
}: WorktreeBaseSettingProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const setting = useSetting(userSettings, 'worktrees.base');
	const saved = setting.value ?? '';
	const editor = useSettingDraft(saved, setting.failure);
	const [checked, setChecked] = React.useState(false);
	if (!setting.supported) return null;
	const base = editor.draft.trim();
	const invalid = checked && base !== '' && !WorktreeReferenceSchema.safeParse(base).success;
	const commit = (): void => {
		if (setting.readOnly) return;
		setChecked(true);
		if (base === '') {
			editor.change('');
			if (setting.modified) setting.restore();
			return;
		}
		if (!WorktreeReferenceSchema.safeParse(base).success) return;
		editor.change(base);
		if (base !== saved) setting.set(base);
	};
	return (
		<SettingsGroup label={intl.formatMessage(terminalSettingsMessages.pageGroupWorktreeBase)}>
			<SettingsRow
				description={intl.formatMessage(terminalSettingsMessages.pageWorktreeBaseDescription)}
				modified={setting.modified}
				query={query}
				setting={TERMINAL_SETTING_ENTRIES.worktreeBase}
				status={
					<SettingFailure
						message={
							invalid
								? intl.formatMessage(terminalSettingsMessages.pageWorktreeBaseInvalid)
								: setting.failureMessage
						}
					/>
				}
				onRestore={
					setting.readOnly
						? undefined
						: () => {
								editor.change(saved);
								setChecked(false);
								setting.restore();
							}
				}
			>
				<Input
					aria-invalid={invalid || undefined}
					aria-label={intl.formatMessage(TERMINAL_SETTING_ENTRIES.worktreeBase.label)}
					autoCapitalize='off'
					autoComplete='off'
					autoCorrect='off'
					className={styles['base']}
					data-code-like='true'
					placeholder='HEAD'
					readOnly={setting.readOnly}
					size='sm'
					spellCheck={false}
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
						setChecked(false);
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
