import { terminalSettingsMessages as messages, type MessageDescriptor } from '@orchbee/i18n';
import type { SettingKey, SettingValues } from '@orchbee/workbench-client-protocol';

import {
	AgentNotificationMode,
	TerminalCompletionReminderMode,
} from '../../terminal-feedback-settings';

/** One entry of a setting's list, named as the list names it. */
interface TerminalSettingChoice<Value> {
	readonly label: MessageDescriptor;
	readonly value: Value;
}

type TerminalSettingChoiceTable = {
	readonly [Key in SettingKey]?: readonly TerminalSettingChoice<NonNullable<SettingValues[Key]>>[];
};

/**
 * The entries of each setting picked from a list, by its key in the settings file, in the list's
 * order: the one place that names them, for the row's list and for Search, which shows the one set.
 */
export const TERMINAL_SETTING_CHOICES = {
	'appearance.file_bar.position': [
		{ label: messages.pageFileBarPositionRight, value: 'right' },
		{ label: messages.pageFileBarPositionLeft, value: 'left' },
	],
	'appearance.mode': [
		{ label: messages.sharedSystem, value: 'system' },
		{ label: messages.applicationThemeLight, value: 'light' },
		{ label: messages.applicationThemeDark, value: 'dark' },
	],
	'appearance.terminal_colors': [
		{ label: messages.pageTerminalColorsTheme, value: 'theme' },
		{ label: messages.pageTerminalColorsHost, value: 'host' },
		{ label: messages.pageTerminalColorsCustom, value: 'custom' },
	],
	'explorer.confirm_undo': [
		{ label: messages.pageFileBarConfirmUndoVerbose, value: 'verbose' },
		{ label: messages.pageFileBarConfirmUndoDefault, value: 'default' },
		{ label: messages.pageFileBarConfirmUndoLight, value: 'light' },
	],
	'general.language': [
		{ label: messages.sharedSystem, value: 'system' },
		{ label: messages.languageEnglish, value: 'en-US' },
		{ label: messages.languageSimplifiedChinese, value: 'zh-CN' },
		{ label: messages.languageTraditionalChinese, value: 'zh-TW' },
		{ label: messages.languageJapanese, value: 'ja-JP' },
		{ label: messages.languageKorean, value: 'ko-KR' },
		{ label: messages.languageGerman, value: 'de-DE' },
		{ label: messages.languageSpanish, value: 'es-ES' },
		{ label: messages.languageFrench, value: 'fr-FR' },
		{ label: messages.languageBrazilianPortuguese, value: 'pt-BR' },
		{ label: messages.languageEuropeanPortuguese, value: 'pt-PT' },
	],
	'git.open_repository_in_parent_folders': [
		{ label: messages.pageFileBarParentRepositoriesAlways, value: 'always' },
		{ label: messages.pageFileBarParentRepositoriesNever, value: 'never' },
		{ label: messages.pageFileBarParentRepositoriesPrompt, value: 'prompt' },
	],
	'notifications.agent_reminder': [
		{ label: messages.pageAgentNotificationsNever, value: AgentNotificationMode.never },
		{ label: messages.pageAgentNotificationsHidden, value: AgentNotificationMode.hidden },
	],
	'notifications.completion_reminder': [
		{ label: messages.pageCompletionRemindersNever, value: TerminalCompletionReminderMode.never },
		{
			label: messages.pageCompletionRemindersUnfocused,
			value: TerminalCompletionReminderMode.unfocused,
		},
		{ label: messages.pageCompletionRemindersAlways, value: TerminalCompletionReminderMode.always },
	],
	'terminal.open_links': [
		{ label: messages.pageOpenLinksOrchbee, value: 'orchbee' },
		{ label: messages.pageOpenLinksLocalInOrchbee, value: 'local-in-orchbee' },
		{ label: messages.pageOpenLinksSystemBrowser, value: 'system-browser' },
	],
	'terminal.macos_option_as_alt': [
		{ label: messages.pageOptionAsAltOff, value: 'off' },
		{ label: messages.pageOptionAsAltLeft, value: 'left' },
		{ label: messages.pageOptionAsAltRight, value: 'right' },
		{ label: messages.pageOptionAsAltBoth, value: 'both' },
	],
} as const satisfies TerminalSettingChoiceTable;

export type TerminalSettingChoiceKey = keyof typeof TERMINAL_SETTING_CHOICES;

/** A value of a setting picked from a list. */
export type TerminalSettingChoiceValue<Key extends TerminalSettingChoiceKey> =
	(typeof TERMINAL_SETTING_CHOICES)[Key][number]['value'];
