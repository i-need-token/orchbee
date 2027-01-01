import { terminalSettingsMessages as messages, type MessageDescriptor } from '@orchbee/i18n';

import type { TerminalSettingsCategory } from '../types/terminal-settings-surface';

/** What finds a setting's row by name: its id, its name, and the reviewed words that also find it. */
export interface TerminalSettingName {
	/** Words parted by commas that also find the setting, in each locale; never shown. */
	readonly aliases?: MessageDescriptor | undefined;
	/** The row's id, which the page and a link to the setting name it by. */
	readonly id: string;
	readonly label: MessageDescriptor;
}

/** A setting of a fixed row, and the category whose page holds it. */
export interface TerminalSettingEntry extends TerminalSettingName {
	readonly category: TerminalSettingsCategory;
}

/**
 * The settings whose rows every Settings window has, by row: the one place that names each. A row
 * of the person's own, such as a launch profile or a saved machine, is named where it is listed.
 */
export const TERMINAL_SETTING_ENTRIES = {
	accentColor: {
		aliases: messages.pageAccentColorAliases,
		category: 'themes',
		id: 'themes.accent-color',
		label: messages.pageAccentColorLabel,
	},
	agentNotifications: {
		aliases: messages.pageAgentNotificationsAliases,
		category: 'notifications',
		id: 'notifications.agent-mode',
		label: messages.pageAgentNotificationsLabel,
	},
	agentPlanLimits: {
		aliases: messages.pageAgentPlanLimitsAliases,
		category: 'agents',
		id: 'agents.plan-limits',
		label: messages.pageAgentPlanLimitsLabel,
	},
	agentPlanLimitsAutoRefresh: {
		aliases: messages.pageAgentPlanLimitsAliases,
		category: 'agents',
		id: 'agents.plan-limits-auto-refresh',
		label: messages.pageAgentPlanLimitsAutoRefreshLabel,
	},
	agentWebPages: {
		category: 'agents',
		id: 'agents.web-pages',
		label: messages.pageAgentWebPagesLabel,
	},
	applicationTheme: {
		aliases: messages.pageApplicationThemeAliases,
		category: 'appearance',
		id: 'appearance.application-theme',
		label: messages.pageApplicationThemeLabel,
	},
	automaticUpdates: {
		aliases: messages.pageAutomaticDownloadAliases,
		category: 'about',
		id: 'about.automatic-updates',
		label: messages.pageAutomaticDownloadLabel,
	},
	backgroundColor: {
		category: 'appearance',
		id: 'appearance.background-color',
		label: messages.pageBackgroundColorLabel,
	},
	completionReminders: {
		aliases: messages.pageCompletionRemindersAliases,
		category: 'notifications',
		id: 'notifications.completion-reminders',
		label: messages.pageCompletionRemindersLabel,
	},
	configFile: {
		category: 'general',
		id: 'settings.config-file',
		label: messages.pageConfigFileLabel,
	},
	confirmClose: {
		aliases: messages.pageConfirmCloseAliases,
		category: 'terminal',
		id: 'terminal.confirm-close',
		label: messages.pageConfirmCloseLabel,
	},
	copyOnSelect: {
		aliases: messages.pageCopyOnSelectAliases,
		category: 'terminal',
		id: 'terminal.copy-on-select',
		label: messages.pageCopyOnSelectLabel,
	},
	darkTheme: {
		category: 'themes',
		id: 'themes.dark',
		label: messages.pageGroupDarkTheme,
	},
	fileBarAutoOpenDroppedFile: {
		category: 'file-bar',
		id: 'file-bar.auto-open-dropped-file',
		label: messages.pageFileBarAutoOpenDroppedFileLabel,
	},
	fileBarAutofetch: {
		aliases: messages.pageFileBarAutofetchAliases,
		category: 'file-bar',
		id: 'file-bar.autofetch',
		label: messages.pageFileBarAutofetchLabel,
	},
	fileBarConfirmDelete: {
		category: 'file-bar',
		id: 'file-bar.confirm-delete',
		label: messages.pageFileBarConfirmDeleteLabel,
	},
	fileBarConfirmDragAndDrop: {
		category: 'file-bar',
		id: 'file-bar.confirm-drag-and-drop',
		label: messages.pageFileBarConfirmDragAndDropLabel,
	},
	fileBarConfirmPasteNative: {
		category: 'file-bar',
		id: 'file-bar.confirm-paste-native',
		label: messages.pageFileBarConfirmPasteNativeLabel,
	},
	fileBarConfirmSync: {
		category: 'file-bar',
		id: 'file-bar.confirm-sync',
		label: messages.pageFileBarConfirmSyncLabel,
	},
	fileBarConfirmUndo: {
		category: 'file-bar',
		id: 'file-bar.confirm-undo',
		label: messages.pageFileBarConfirmUndoLabel,
	},
	fileBarEnableUndo: {
		category: 'file-bar',
		id: 'file-bar.enable-undo',
		label: messages.pageFileBarEnableUndoLabel,
	},
	fileBarExcludeGitIgnore: {
		aliases: messages.pageFileBarExcludeGitIgnoreAliases,
		category: 'file-bar',
		id: 'file-bar.exclude-git-ignore',
		label: messages.pageFileBarExcludeGitIgnoreLabel,
	},
	fileBarIgnoreLimitWarning: {
		category: 'file-bar',
		id: 'file-bar.ignore-limit-warning',
		label: messages.pageFileBarIgnoreLimitWarningLabel,
	},
	fileBarIgnoreMissingGitWarning: {
		category: 'file-bar',
		id: 'file-bar.ignore-missing-git-warning',
		label: messages.pageFileBarIgnoreMissingGitWarningLabel,
	},
	fileBarParentRepositories: {
		category: 'file-bar',
		id: 'file-bar.parent-repositories',
		label: messages.pageFileBarParentRepositoriesLabel,
	},
	fileBarPosition: {
		aliases: messages.pageFileBarPositionAliases,
		category: 'file-bar',
		id: 'file-bar.position',
		label: messages.pageFileBarPositionLabel,
	},
	fileBarSmartCommit: {
		aliases: messages.pageFileBarSmartCommitAliases,
		category: 'file-bar',
		id: 'file-bar.smart-commit',
		label: messages.pageFileBarSmartCommitLabel,
	},
	fileBarSuggestSmartCommit: {
		category: 'file-bar',
		id: 'file-bar.suggest-smart-commit',
		label: messages.pageFileBarSuggestSmartCommitLabel,
	},
	font: {
		aliases: messages.pageFontAliases,
		category: 'appearance',
		id: 'appearance.font',
		label: messages.pageFontLabel,
	},
	fontSize: {
		aliases: messages.pageFontSizeAliases,
		category: 'appearance',
		id: 'appearance.font-size',
		label: messages.pageFontSizeLabel,
	},
	language: {
		aliases: messages.pageLanguageAliases,
		category: 'general',
		id: 'general.language',
		label: messages.pageLanguageLabel,
	},
	lightTheme: {
		category: 'themes',
		id: 'themes.light',
		label: messages.pageGroupLightTheme,
	},
	notificationSound: {
		aliases: messages.pageSoundAliases,
		category: 'notifications',
		id: 'notifications.sound',
		label: messages.pageSoundLabel,
	},
	openLinks: {
		category: 'terminal',
		id: 'terminal.open-links',
		label: messages.pageOpenLinksLabel,
	},
	optionAsAlt: {
		aliases: messages.pageOptionAsAltAliases,
		category: 'terminal',
		id: 'terminal.macos-option-as-alt',
		label: messages.pageOptionAsAltLabel,
	},
	quotaResumeEnabled: {
		category: 'agents',
		id: 'agents.quota-resume.enabled',
		label: messages.pageQuotaResumeEnabled,
	},
	quotaResumePrompt: {
		category: 'agents',
		id: 'agents.quota-resume.prompt',
		label: messages.pageQuotaResumePrompt,
	},
	worktreePath: {
		aliases: messages.pageWorktreePathAliases,
		category: 'worktrees',
		id: 'worktrees.path',
		label: messages.pageWorktreePathLabel,
	},
	worktreeBase: {
		aliases: messages.pageWorktreeBaseAliases,
		category: 'worktrees',
		id: 'worktrees.base',
		label: messages.pageWorktreeBaseLabel,
	},
	worktreeRepositories: {
		aliases: messages.pageWorktreeRepositoriesAliases,
		category: 'worktrees',
		id: 'worktrees.repositories',
		label: messages.pageWorktreeRepositoriesLabel,
	},
	restoreTerminals: {
		category: 'terminal',
		id: 'terminal.restore-after-restart',
		label: messages.pageRestoreTerminalsLabel,
	},
	terminalColors: {
		aliases: messages.pageTerminalColorsAliases,
		category: 'appearance',
		id: 'appearance.terminal-colors',
		label: messages.pageTerminalColorsLabel,
	},
	terminalHistory: {
		aliases: messages.pageTerminalHistoryAliases,
		category: 'terminal',
		id: 'terminal.history',
		label: messages.pageTerminalHistoryLabel,
	},
	textColor: {
		aliases: messages.pageTextColorAliases,
		category: 'appearance',
		id: 'appearance.text-color',
		label: messages.pageTextColorLabel,
	},
} as const satisfies Readonly<Record<string, TerminalSettingEntry>>;
