import { terminalSettingsMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import { Switch } from '@orchbee/ui/components';
import { isSettingOnPage } from '@orchbee/workbench-client-protocol';
import type * as React from 'react';

import type { UserSettingsControl } from '../../../user-settings';
import {
	TERMINAL_SETTING_ENTRIES,
	type TerminalSettingEntry,
} from '../../constants/terminal-setting-entries';
import { useSetting } from '../../hooks/useSetting';
import { SettingFailure } from '../setting-failure/SettingFailure';
import { SettingsGroup } from '../settings-group/SettingsGroup';
import { SettingsRow } from '../settings-row/SettingsRow';
import { SettingsSelect } from '../settings-select/SettingsSelect';

interface FileBarSettingsProps {
	readonly query: string;
	readonly userSettings: UserSettingsControl;
}

/** The File Bar's on and off keys: what its views hide, confirm, suggest, fetch and warn about. */
type FileBarSwitchKey =
	| 'explorer.auto_open_dropped_file'
	| 'explorer.confirm_delete'
	| 'explorer.confirm_drag_and_drop'
	| 'explorer.confirm_paste_native'
	| 'explorer.enable_undo'
	| 'explorer.exclude_git_ignore'
	| 'git.autofetch'
	| 'git.confirm_sync'
	| 'git.enable_smart_commit'
	| 'git.ignore_limit_warning'
	| 'git.ignore_missing_git_warning'
	| 'git.suggest_smart_commit';

interface FileBarSwitch {
	readonly description: MessageDescriptor;
	readonly key: FileBarSwitchKey;
	readonly setting: TerminalSettingEntry;
}

const EXPLORER_SWITCHES: readonly FileBarSwitch[] = [
	{
		description: terminalSettingsMessages.pageFileBarConfirmDeleteDescription,
		key: 'explorer.confirm_delete',
		setting: TERMINAL_SETTING_ENTRIES.fileBarConfirmDelete,
	},
	{
		description: terminalSettingsMessages.pageFileBarConfirmDragAndDropDescription,
		key: 'explorer.confirm_drag_and_drop',
		setting: TERMINAL_SETTING_ENTRIES.fileBarConfirmDragAndDrop,
	},
	{
		description: terminalSettingsMessages.pageFileBarConfirmPasteNativeDescription,
		key: 'explorer.confirm_paste_native',
		setting: TERMINAL_SETTING_ENTRIES.fileBarConfirmPasteNative,
	},
	{
		description: terminalSettingsMessages.pageFileBarAutoOpenDroppedFileDescription,
		key: 'explorer.auto_open_dropped_file',
		setting: TERMINAL_SETTING_ENTRIES.fileBarAutoOpenDroppedFile,
	},
	{
		description: terminalSettingsMessages.pageFileBarExcludeGitIgnoreDescription,
		key: 'explorer.exclude_git_ignore',
		setting: TERMINAL_SETTING_ENTRIES.fileBarExcludeGitIgnore,
	},
	{
		description: terminalSettingsMessages.pageFileBarEnableUndoDescription,
		key: 'explorer.enable_undo',
		setting: TERMINAL_SETTING_ENTRIES.fileBarEnableUndo,
	},
];

/** Source Control's switches after the parent repository choice, in the settings table's order. */
const SOURCE_CONTROL_SWITCHES: readonly FileBarSwitch[] = [
	{
		description: terminalSettingsMessages.pageFileBarSmartCommitDescription,
		key: 'git.enable_smart_commit',
		setting: TERMINAL_SETTING_ENTRIES.fileBarSmartCommit,
	},
	{
		description: terminalSettingsMessages.pageFileBarSuggestSmartCommitDescription,
		key: 'git.suggest_smart_commit',
		setting: TERMINAL_SETTING_ENTRIES.fileBarSuggestSmartCommit,
	},
	{
		description: terminalSettingsMessages.pageFileBarConfirmSyncDescription,
		key: 'git.confirm_sync',
		setting: TERMINAL_SETTING_ENTRIES.fileBarConfirmSync,
	},
	{
		description: terminalSettingsMessages.pageFileBarAutofetchDescription,
		key: 'git.autofetch',
		setting: TERMINAL_SETTING_ENTRIES.fileBarAutofetch,
	},
	{
		description: terminalSettingsMessages.pageFileBarIgnoreLimitWarningDescription,
		key: 'git.ignore_limit_warning',
		setting: TERMINAL_SETTING_ENTRIES.fileBarIgnoreLimitWarning,
	},
	{
		description: terminalSettingsMessages.pageFileBarIgnoreMissingGitWarningDescription,
		key: 'git.ignore_missing_git_warning',
		setting: TERMINAL_SETTING_ENTRIES.fileBarIgnoreMissingGitWarning,
	},
];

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
				{switchRows(EXPLORER_SWITCHES)}
				<ConfirmUndoRow query={query} userSettings={userSettings} />
			</SettingsGroup>
			<SettingsGroup
				label={intl.formatMessage(terminalSettingsMessages.pageFileBarGroupSourceControl)}
			>
				<ParentRepositoriesRow query={query} userSettings={userSettings} />
				{switchRows(SOURCE_CONTROL_SWITCHES)}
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
				options={[
					{
						label: intl.formatMessage(terminalSettingsMessages.pageFileBarPositionRight),
						value: 'right',
					},
					{
						label: intl.formatMessage(terminalSettingsMessages.pageFileBarPositionLeft),
						value: 'left',
					},
				]}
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
				options={[
					{
						label: intl.formatMessage(terminalSettingsMessages.pageFileBarConfirmUndoVerbose),
						value: 'verbose',
					},
					{
						label: intl.formatMessage(terminalSettingsMessages.pageFileBarConfirmUndoDefault),
						value: 'default',
					},
					{
						label: intl.formatMessage(terminalSettingsMessages.pageFileBarConfirmUndoLight),
						value: 'light',
					},
				]}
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
				options={[
					{
						label: intl.formatMessage(terminalSettingsMessages.pageFileBarParentRepositoriesAlways),
						value: 'always',
					},
					{
						label: intl.formatMessage(terminalSettingsMessages.pageFileBarParentRepositoriesNever),
						value: 'never',
					},
					{
						label: intl.formatMessage(terminalSettingsMessages.pageFileBarParentRepositoriesPrompt),
						value: 'prompt',
					},
				]}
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
