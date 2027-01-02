import { terminalSettingsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { settingDefault } from '@orchbee/workbench-client-protocol';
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
import { useSetting } from '../../hooks/useSetting';
import { useUserSettings } from '../../hooks/useUserSettings';
import type { TerminalSettingsFolderPicker } from '../../types/terminal-settings-surface';
import { SettingsGroup } from '../settings-group/SettingsGroup';
import { WorktreeBaseRow } from './components/worktree-base-row/WorktreeBaseRow';
import { WorktreePathRow } from './components/worktree-path-row/WorktreePathRow';
import { WorktreeRepositorySettings } from './components/worktree-repository-settings/WorktreeRepositorySettings';

interface WorktreeSettingsProps {
	/** The repository whose page Settings opened on, by the folder of its main checkout. */
	readonly landedRepository: string | null;
	readonly query: string;
	readonly selectFolder: TerminalSettingsFolderPicker | undefined;
	readonly userSettings: UserSettingsControl;
}

/**
 * Where new worktrees go and where their branches start in every repository, then the repositories
 * with values of their own. Saving the location retires the earlier `worktrees.directory`, whose
 * rule the field shows until then.
 */
export function WorktreeSettings({
	landedRepository,
	query,
	selectFolder,
	userSettings,
}: WorktreeSettingsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const state = useUserSettings(userSettings);
	const base = useSetting(userSettings, 'worktrees.base');
	const { snapshot } = state;
	const path = readWorktreePath(snapshot);
	if (snapshot === null || path === null) return null;
	return (
		<>
			<SettingsGroup label={intl.formatMessage(terminalSettingsMessages.pageGroupWorktreeLocation)}>
				<WorktreePathRow
					fallback={settingDefault('worktrees.path')}
					field={{
						failure: settingFailure(state, 'worktrees.path'),
						modified: isWorktreePathSet(snapshot),
						readOnly: isSettingsFileReadOnly(snapshot),
						save: (value) => {
							void userSettings.edit(worktreePathChanges(snapshot, value));
						},
						value: path,
					}}
					platform={snapshot.platform}
					query={query}
					setting={TERMINAL_SETTING_ENTRIES.worktreePath}
				/>
			</SettingsGroup>
			{base.supported ? (
				<SettingsGroup label={intl.formatMessage(terminalSettingsMessages.pageGroupWorktreeBase)}>
					<WorktreeBaseRow
						description={intl.formatMessage(terminalSettingsMessages.pageWorktreeBaseDescription)}
						fallback='HEAD'
						field={{ ...base, save: base.set, value: base.value ?? '' }}
						query={query}
						setting={TERMINAL_SETTING_ENTRIES.worktreeBase}
					/>
				</SettingsGroup>
			) : null}
			<WorktreeRepositorySettings
				landedRepository={landedRepository}
				query={query}
				selectFolder={selectFolder}
				userSettings={userSettings}
			/>
		</>
	);
}
