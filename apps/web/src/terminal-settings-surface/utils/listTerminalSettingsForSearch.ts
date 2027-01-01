import { ACCENT_COLORS } from '@orchbee/design-tokens/accent-color';
import { terminalSettingsMessages as messages, type MessageDescriptor } from '@orchbee/i18n';
import { resolveTerminalColorTheme, type TerminalColorTheme } from '@orchbee/terminal';
import {
	isSettingOnPage,
	type SettingKey,
	type SettingsSnapshot,
	type SettingValues,
} from '@orchbee/workbench-client-protocol';

import { readSetting, readWorktreePath, readWorktreeRepositories } from '../../user-settings';
import { ACCENT_COLOR_NAME_MESSAGES } from '../constants/accent-color-names';
import { COLOR_THEME_NAME_MESSAGES } from '../constants/color-theme-names';
import {
	FILE_BAR_EXPLORER_SWITCHES,
	FILE_BAR_SOURCE_CONTROL_SWITCHES,
} from '../constants/file-bar-switches';
import {
	TERMINAL_SETTING_CHOICES,
	type TerminalSettingChoiceKey,
} from '../constants/terminal-setting-choices';
import {
	TERMINAL_SETTING_ENTRIES as entries,
	type TerminalSettingEntry,
} from '../constants/terminal-setting-entries';
import type { TerminalSettingsCategory } from '../types/terminal-settings-surface';
import {
	shownTerminalSettingsCategories,
	type TerminalSettingsAvailability,
} from './shownTerminalSettingsCategories';
import { formatScrollbackMegabytes } from './terminal-settings-draft-parsing';

/** What a setting is set to, in words: a message, or text such as a font's own name. */
type TerminalSettingSearchValue =
	| {
			readonly message: MessageDescriptor;
			readonly values?: Readonly<Record<string, string>> | undefined;
	  }
	| { readonly text: string };

/** A setting as Search lists it: a row the Settings window shows now, and what it is set to. */
export interface TerminalSettingSearchEntry {
	/** Messages of words parted by commas that also find the setting, in either language; never shown. */
	readonly aliases: readonly MessageDescriptor[];
	readonly category: {
		readonly id: TerminalSettingsCategory;
		readonly label: MessageDescriptor;
		/** The category's place in the window's navigation. */
		readonly order: number;
	};
	/** The row's id, which a landing in Settings names. */
	readonly id: string;
	readonly label: MessageDescriptor;
	/** What it is set to; null for a row that shows no value, as one holding the person's own words. */
	readonly value: TerminalSettingSearchValue | null;
}

interface ListTerminalSettingsForSearchOptions extends TerminalSettingsAvailability {
	readonly colorThemes: readonly TerminalColorTheme[];
	/** The settings file as last read; null before the first read, which leaves every default. */
	readonly settings: SettingsSnapshot | null;
	/** Whether the Session serves web pages, whose settings show only then. */
	readonly webPagesOffered?: boolean | undefined;
}

/** A row in the window's order, what it is set to, and the name of a group that also finds it. */
type SearchRow = readonly [
	entry: TerminalSettingEntry,
	value: TerminalSettingSearchValue | null,
	group?: MessageDescriptor,
];

/** The keys whose value is on or off. */
type ToggleKey = {
	readonly [Key in SettingKey]: SettingValues[Key] extends boolean ? Key : never;
}[SettingKey];

/**
 * The rows the Settings window shows now, each category's in the page's order and the categories in
 * the window's: each named as its row is, found by its aliases, and with what it is set to.
 */
export function listTerminalSettingsForSearch({
	colorThemes,
	settings,
	webPagesOffered = false,
	...availability
}: ListTerminalSettingsForSearchOptions): readonly TerminalSettingSearchEntry[] {
	const read = <Key extends SettingKey>(key: Key) => readSetting(settings, key);
	const toggle = (key: ToggleKey): TerminalSettingSearchValue =>
		read(key) === true ? { message: messages.valueOn } : { message: messages.valueOff };
	const choice = (key: TerminalSettingChoiceKey): TerminalSettingSearchValue | null => {
		const choices: readonly { readonly label: MessageDescriptor; readonly value: string }[] =
			TERMINAL_SETTING_CHOICES[key];
		const chosen = choices.find((each) => each.value === read(key));
		return chosen === undefined ? null : { message: chosen.label };
	};
	const theme = (polarity: TerminalColorTheme['polarity']): TerminalSettingSearchValue => {
		const slot = read(polarity === 'dark' ? 'appearance.dark_theme' : 'appearance.light_theme');
		const { id } = resolveTerminalColorTheme(polarity, slot, colorThemes);
		const name = COLOR_THEME_NAME_MESSAGES.get(id);
		return name === undefined ? { text: id } : { message: name };
	};
	const accentColor = (): TerminalSettingSearchValue => {
		const chosen = read('appearance.accent_color');
		if (chosen === 'auto') return { message: messages.pageAccentColorTheme };
		const ready = ACCENT_COLORS.find(({ color }) => color === chosen);
		return ready === undefined
			? { text: chosen }
			: { message: ACCENT_COLOR_NAME_MESSAGES[ready.id] };
	};
	const onPage = (key: SettingKey, row: SearchRow): readonly SearchRow[] =>
		isSettingOnPage(key) ? [row] : [];
	// A page setting shows only where the Session serves pages and publishes its key.
	const onPagesPage = (key: SettingKey, row: SearchRow): readonly SearchRow[] =>
		webPagesOffered && settings !== null && Object.hasOwn(settings.values, key)
			? onPage(key, row)
			: [];
	const worktreePath = readWorktreePath(settings);
	const repositories = readWorktreeRepositories(settings);
	const fontFamily = read('terminal.font_family');
	const custom = read('appearance.terminal_colors') === 'custom';
	// The quota rows show only while the Server publishes their keys, as an older one does not.
	const quotaResume =
		settings !== null &&
		Object.hasOwn(settings.values, 'agents.quota_resume.enabled') &&
		Object.hasOwn(settings.values, 'agents.quota_resume.prompt');
	const rows: readonly SearchRow[] = [
		[entries.language, choice('general.language')],
		[entries.configFile, null],
		[entries.applicationTheme, choice('appearance.mode')],
		[entries.terminalColors, choice('appearance.terminal_colors')],
		...(custom
			? ([
					[entries.textColor, { text: read('appearance.custom_foreground') }],
					[entries.backgroundColor, { text: read('appearance.custom_background') }],
				] as const)
			: []),
		[entries.fontSize, { text: String(read('terminal.font_size')) }],
		[
			entries.font,
			fontFamily === null || fontFamily === ''
				? { message: messages.pageFontBuiltIn }
				: { text: fontFamily },
		],
		...(settings === null || !Object.hasOwn(settings.values, 'appearance.accent_color')
			? []
			: [[entries.accentColor, accentColor()] as const]),
		[entries.lightTheme, theme('light')],
		[entries.darkTheme, theme('dark')],
		...(availability.terminalInteractionSettingsController === undefined
			? []
			: [[entries.copyOnSelect, toggle('terminal.copy_on_select')] as const]),
		...onPagesPage('terminal.open_links', [entries.openLinks, choice('terminal.open_links')]),
		...(availability.macosTerminalInputSettingsController === undefined
			? []
			: [[entries.optionAsAlt, choice('terminal.macos_option_as_alt')] as const]),
		...(availability.terminalDefaultSettingsControl === undefined
			? []
			: [
					[
						entries.terminalHistory,
						{
							message: messages.valueMegabytes,
							values: { megabytes: formatScrollbackMegabytes(read('terminal.scrollback_bytes')) },
						},
					] as const,
				]),
		...(settings === null || !Object.hasOwn(settings.values, 'terminal.confirm_close')
			? []
			: [[entries.confirmClose, toggle('terminal.confirm_close')] as const]),
		[entries.restoreTerminals, toggle('terminal.restore_after_restart')],
		...(worktreePath === null
			? []
			: onPage('worktrees.path', [
					entries.worktreePath,
					{ text: worktreePath },
					messages.pageGroupWorktreeLocation,
				])),
		...(settings === null || !Object.hasOwn(settings.values, 'worktrees.base')
			? []
			: onPage('worktrees.base', [
					entries.worktreeBase,
					{ text: read('worktrees.base') ?? 'HEAD' },
					messages.pageGroupWorktreeBase,
				])),
		// How many there are, and never which, since a person entered them.
		...(repositories === null
			? []
			: [
					[
						entries.worktreeRepositories,
						repositories.length === 0 ? null : { text: String(repositories.length) },
					] as const,
				]),
		...onPage('appearance.file_bar.position', [
			entries.fileBarPosition,
			choice('appearance.file_bar.position'),
		]),
		...FILE_BAR_EXPLORER_SWITCHES.flatMap((row) => onPage(row.key, [row.setting, toggle(row.key)])),
		...onPage('explorer.confirm_undo', [
			entries.fileBarConfirmUndo,
			choice('explorer.confirm_undo'),
		]),
		...onPage('git.open_repository_in_parent_folders', [
			entries.fileBarParentRepositories,
			choice('git.open_repository_in_parent_folders'),
		]),
		...FILE_BAR_SOURCE_CONTROL_SWITCHES.flatMap((row) =>
			onPage(row.key, [row.setting, toggle(row.key)]),
		),
		[entries.agentNotifications, choice('notifications.agent_reminder')],
		[entries.completionReminders, choice('notifications.completion_reminder')],
		[entries.notificationSound, toggle('notifications.sound')],
		// The quota rows are found by their group's name too, as the window's own search finds them.
		...(quotaResume
			? ([
					[
						entries.quotaResumeEnabled,
						toggle('agents.quota_resume.enabled'),
						messages.pageQuotaResumeGroup,
					],
					// The prompt is the person's own words, which Search never shows.
					[entries.quotaResumePrompt, null, messages.pageQuotaResumeGroup],
				] as const)
			: []),
		...(settings !== null && Object.hasOwn(settings.values, 'agents.plan_limits')
			? onPage('agents.plan_limits', [
					entries.agentPlanLimits,
					toggle('agents.plan_limits'),
					messages.pageGroupPlanLimits,
				])
			: []),
		...(settings !== null &&
		read('agents.plan_limits') &&
		Object.hasOwn(settings.values, 'agents.plan_limits_auto_refresh')
			? onPage('agents.plan_limits_auto_refresh', [
					entries.agentPlanLimitsAutoRefresh,
					toggle('agents.plan_limits_auto_refresh'),
					messages.pageGroupPlanLimits,
				])
			: []),
		...onPagesPage('agents.web_pages', [
			entries.agentWebPages,
			toggle('agents.web_pages'),
			messages.pageGroupWebPages,
		]),
		...onPage('update.automatic', [entries.automaticUpdates, toggle('update.automatic')]),
	];
	const categories = shownTerminalSettingsCategories(availability, false);
	return rows.flatMap(([entry, value, group]) => {
		const order = categories.findIndex((category) => category.id === entry.category);
		const category = categories[order];
		if (category === undefined) return [];
		return [
			{
				aliases: [
					...(entry.aliases === undefined ? [] : [entry.aliases]),
					...(group === undefined ? [] : [group]),
				],
				category: { id: category.id, label: category.label, order },
				id: entry.id,
				label: entry.label,
				value,
			},
		];
	});
}
