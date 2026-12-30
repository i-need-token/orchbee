import { terminalSettingsMessages, type MessageDescriptor } from '@orchbee/i18n';

import { TERMINAL_SETTING_ENTRIES, type TerminalSettingEntry } from './terminal-setting-entries';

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
	| 'git.show_line_counts'
	| 'git.suggest_smart_commit';

/** One switch row of the File Bar page: its key, the row's name, and what it does. */
export interface FileBarSwitch {
	readonly description: MessageDescriptor;
	readonly key: FileBarSwitchKey;
	readonly setting: TerminalSettingEntry;
}

/** The Explorer's switches before the Undo choice, in the page's order. */
export const FILE_BAR_EXPLORER_SWITCHES: readonly FileBarSwitch[] = [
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
export const FILE_BAR_SOURCE_CONTROL_SWITCHES: readonly FileBarSwitch[] = [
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
		description: terminalSettingsMessages.pageFileBarShowLineCountsDescription,
		key: 'git.show_line_counts',
		setting: TERMINAL_SETTING_ENTRIES.fileBarShowLineCounts,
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
