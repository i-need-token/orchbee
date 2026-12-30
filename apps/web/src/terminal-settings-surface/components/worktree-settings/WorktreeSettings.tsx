import { terminalSettingsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Input } from '@orchbee/ui/components';
import { worktreePathPatternRefusal } from '@orchbee/workbench-client-protocol';
import type * as React from 'react';

import {
	isSettingsFileReadOnly,
	isWorktreePathSet,
	readWorktreePath,
	settingFailure,
	worktreePathChanges,
	type UserSettingsControl,
} from '../../../user-settings';
import { TERMINAL_SETTING_ENTRIES } from '../../constants/terminal-setting-entries';
import { useSettingDraft } from '../../hooks/useSettingDraft';
import { useUserSettings } from '../../hooks/useUserSettings';
import type { TerminalSettingsFolderPicker } from '../../types/terminal-settings-surface';
import { settingsFailureMessage } from '../../utils/settings-failure-message';
import { SettingFailure } from '../setting-failure/SettingFailure';
import { SettingsGroup } from '../settings-group/SettingsGroup';
import { SettingsRow } from '../settings-row/SettingsRow';
import { WorktreeBaseSetting } from './components/worktree-base-setting/WorktreeBaseSetting';
import { WorktreePathPreview } from './components/worktree-path-preview/WorktreePathPreview';
import { WorktreeRepositorySettings } from './components/worktree-repository-settings/WorktreeRepositorySettings';
import { WORKTREE_PATH_VARIABLES } from './constants/worktree-path-variables';
import styles from './WorktreeSettings.module.css';

interface WorktreeSettingsProps {
	readonly query: string;
	readonly selectFolder: TerminalSettingsFolderPicker | undefined;
	readonly userSettings: UserSettingsControl;
}

/**
 * Where new worktrees go: one rule the Server fills in with each repository and branch, shown with
 * where it puts a branch of an example repository as the person types. Saving it retires the
 * earlier `worktrees.directory`, whose rule the field shows until then. Where their branches start
 * follows it, then the repositories with values of their own.
 */
export function WorktreeSettings({
	query,
	selectFolder,
	userSettings,
}: WorktreeSettingsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const state = useUserSettings(userSettings);
	const { snapshot } = state;
	const pattern = readWorktreePath(snapshot);
	const failure = settingFailure(state, 'worktrees.path');
	const editor = useSettingDraft(pattern ?? '', failure);
	if (snapshot === null || pattern === null) return null;
	const readOnly = isSettingsFileReadOnly(snapshot);
	const entry = TERMINAL_SETTING_ENTRIES.worktreePath;
	const label = intl.formatMessage(entry.label);
	const draft = editor.draft;
	const refusal = draft === '' ? null : worktreePathPatternRefusal(draft);
	const commit = (): void => {
		if (readOnly || refusal !== null || draft === pattern) return;
		// A blank field takes the default back.
		if (draft === '' && !isWorktreePathSet(snapshot)) return;
		void userSettings.edit(worktreePathChanges(snapshot, draft === '' ? null : draft));
	};
	return (
		<>
			<SettingsGroup label={intl.formatMessage(terminalSettingsMessages.pageGroupWorktreeLocation)}>
				<SettingsRow
					description={intl.formatMessage(
						terminalSettingsMessages.pageWorktreePathDescription,
						WORKTREE_PATH_VARIABLES,
					)}
					modified={isWorktreePathSet(snapshot)}
					preview={
						<WorktreePathPreview
							pattern={draft === '' ? pattern : draft}
							platform={snapshot.platform}
						/>
					}
					query={query}
					setting={entry}
					status={
						<SettingFailure
							message={
								failure === null ? null : intl.formatMessage(settingsFailureMessage(failure))
							}
						/>
					}
					onRestore={
						readOnly
							? undefined
							: () => {
									void userSettings.edit(worktreePathChanges(snapshot, null));
								}
					}
				>
					<Input
						aria-invalid={refusal === null ? undefined : true}
						aria-label={label}
						autoComplete='off'
						className={styles['pattern']}
						data-code-like='true'
						readOnly={readOnly}
						size='sm'
						spellCheck={false}
						value={draft}
						onBlur={(event) => {
							// Moving to Restore must not save a draft the user is discarding.
							if (
								event.relatedTarget instanceof HTMLButtonElement &&
								event.currentTarget.closest('[data-settings-row]')?.contains(event.relatedTarget)
							)
								return;
							commit();
						}}
						onChange={(event) => editor.change(event.currentTarget.value)}
						onKeyDown={(event) => {
							if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
								event.preventDefault();
								event.currentTarget.blur();
							}
						}}
					/>
				</SettingsRow>
			</SettingsGroup>
			<WorktreeBaseSetting query={query} userSettings={userSettings} />
			<WorktreeRepositorySettings
				query={query}
				selectFolder={selectFolder}
				userSettings={userSettings}
			/>
		</>
	);
}
