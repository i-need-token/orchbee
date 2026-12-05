import { terminalSettingsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Switch } from '@orchbee/ui/components';
import { isSettingOnPage } from '@orchbee/workbench-client-protocol';
import type * as React from 'react';

import type { UserSettingsControl } from '../../../user-settings';
import {
	FILE_BAR_EXPLORER_SWITCHES,
	FILE_BAR_SOURCE_CONTROL_SWITCHES,
	type FileBarSwitch,
} from '../../constants/file-bar-switches';
import { TERMINAL_SETTING_ENTRIES } from '../../constants/terminal-setting-entries';
import { useSetting } from '../../hooks/useSetting';
import { SettingFailure } from '../setting-failure/SettingFailure';
import { SettingsGroup } from '../settings-group/SettingsGroup';
import { SettingsRow } from '../settings-row/SettingsRow';
import { SettingsSelect } from '../settings-select/SettingsSelect';
import { terminalSettingChoiceOptions } from '../../utils/terminalSettingChoiceOptions';

interface FileBarSettingsProps {
	readonly query: string;
	readonly userSettings: UserSettingsControl;
}

/**
 * The File Bar's side and what its views ask, suggest and warn about. A row shows once the settings
 * registry marks its key for the page, which a key's feature does when it ships.
 */
export function FileBarSettings({ query, userSettings }: FileBarSettingsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const switchRows = (rows: readonly FileBarSwitch[]): React.ReactNode =>
		rows.map((row) => (
			<FileBarSwitchRow key={row.key} query={query} row={row} userSettings={userSettings} />
		));
	return (
		<>
			<SettingsGroup label={intl.formatMessage(terminalSettingsMessages.pageFileBarGroupLayout)}>
				<PositionRow query={query} userSettings={userSettings} />
			</SettingsGroup>
			<SettingsGroup label={intl.formatMessage(terminalSettingsMessages.pageFileBarGroupExplorer)}>
				{switchRows(FILE_BAR_EXPLORER_SWITCHES)}
				<ConfirmUndoRow query={query} userSettings={userSettings} />
			</SettingsGroup>
			<SettingsGroup
				label={intl.formatMessage(terminalSettingsMessages.pageFileBarGroupSourceControl)}
			>
				<ParentRepositoriesRow query={query} userSettings={userSettings} />
				{switchRows(FILE_BAR_SOURCE_CONTROL_SWITCHES)}
			</SettingsGroup>
		</>
	);
}

/** The side of the terminal area the File Bar docks on, which Move File Bar Left and Right write. */
function PositionRow({ query, userSettings }: FileBarSettingsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const position = useSetting(userSettings, 'appearance.file_bar.position');
	if (!isSettingOnPage('appearance.file_bar.position')) return null;
	const label = intl.formatMessage(TERMINAL_SETTING_ENTRIES.fileBarPosition.label);
	return (
		<SettingsRow
			description={intl.formatMessage(terminalSettingsMessages.pageFileBarPositionDescription)}
			modified={position.modified}
			query={query}
			setting={TERMINAL_SETTING_ENTRIES.fileBarPosition}
			status={<SettingFailure message={position.failureMessage} />}
			onRestore={position.readOnly ? undefined : position.restore}
		>
			<SettingsSelect
				disabled={position.readOnly}
				label={label}
				options={terminalSettingChoiceOptions(intl, 'appearance.file_bar.position')}
				value={position.value}
				onValueChange={(value): void => {
					position.set(value);
				}}
			/>
		</SettingsRow>
	);
}

/** Which of the Explorer's operations Undo asks about first, as VS Code's setting names them. */
function ConfirmUndoRow({ query, userSettings }: FileBarSettingsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const confirmUndo = useSetting(userSettings, 'explorer.confirm_undo');
	if (!isSettingOnPage('explorer.confirm_undo')) return null;
	const label = intl.formatMessage(TERMINAL_SETTING_ENTRIES.fileBarConfirmUndo.label);
	return (
		<SettingsRow
			description={intl.formatMessage(terminalSettingsMessages.pageFileBarConfirmUndoDescription)}
			modified={confirmUndo.modified}
			query={query}
			setting={TERMINAL_SETTING_ENTRIES.fileBarConfirmUndo}
			status={<SettingFailure message={confirmUndo.failureMessage} />}
			onRestore={confirmUndo.readOnly ? undefined : confirmUndo.restore}
		>
			<SettingsSelect
				disabled={confirmUndo.readOnly}
				label={label}
				options={terminalSettingChoiceOptions(intl, 'explorer.confirm_undo')}
				value={confirmUndo.value}
				onValueChange={(value): void => {
					confirmUndo.set(value);
				}}
			/>
		</SettingsRow>
	);
}

/** Whether Source Control opens a Git repository above a Workspace's directory, as VS Code asks. */
function ParentRepositoriesRow({ query, userSettings }: FileBarSettingsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const parentRepositories = useSetting(userSettings, 'git.open_repository_in_parent_folders');
	if (!isSettingOnPage('git.open_repository_in_parent_folders')) return null;
	const label = intl.formatMessage(TERMINAL_SETTING_ENTRIES.fileBarParentRepositories.label);
	return (
		<SettingsRow
			description={intl.formatMessage(
				terminalSettingsMessages.pageFileBarParentRepositoriesDescription,
			)}
			modified={parentRepositories.modified}
			query={query}
			setting={TERMINAL_SETTING_ENTRIES.fileBarParentRepositories}
			status={<SettingFailure message={parentRepositories.failureMessage} />}
			onRestore={parentRepositories.readOnly ? undefined : parentRepositories.restore}
		>
			<SettingsSelect
				disabled={parentRepositories.readOnly}
				label={label}
				options={terminalSettingChoiceOptions(intl, 'git.open_repository_in_parent_folders')}
				value={parentRepositories.value}
				onValueChange={(value): void => {
					parentRepositories.set(value);
				}}
			/>
		</SettingsRow>
	);
}

interface FileBarSwitchRowProps {
	readonly query: string;
	readonly row: FileBarSwitch;
	readonly userSettings: UserSettingsControl;
}

function FileBarSwitchRow({ query, row, userSettings }: FileBarSwitchRowProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const setting = useSetting(userSettings, row.key);
	if (!isSettingOnPage(row.key)) return null;
	const label = intl.formatMessage(row.setting.label);
	return (
		<SettingsRow
			description={intl.formatMessage(row.description)}
			modified={setting.modified}
			query={query}
			setting={row.setting}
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
	);
}
