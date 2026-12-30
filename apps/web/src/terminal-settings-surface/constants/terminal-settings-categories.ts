import { terminalSettingsMessages, type MessageDescriptor } from '@orchbee/i18n';
import type { ProductIconName } from '@orchbee/ui/components';

import type { TerminalSettingsCategory } from '../types/terminal-settings-surface';

interface TerminalSettingsCategoryDefinition {
	/**
	 * Whether the category ends with the row that points to config.toml for remaining options: the
	 * Session's own where `scope` says that the settings are, else the computer's.
	 */
	readonly configFile: boolean;
	readonly icon: ProductIconName;
	readonly id: TerminalSettingsCategory;
	readonly label: MessageDescriptor;
	/** Whose settings these are, under the title of a category that does not set the computer's. */
	readonly scope?: MessageDescriptor;
}

/** The Settings categories in navigation order. */
export const TERMINAL_SETTINGS_CATEGORIES: readonly TerminalSettingsCategoryDefinition[] = [
	{
		configFile: true,
		icon: 'settings',
		id: 'general',
		label: terminalSettingsMessages.pageCategoryGeneral,
	},
	{
		configFile: true,
		icon: 'appearance',
		id: 'appearance',
		label: terminalSettingsMessages.pageCategoryAppearance,
	},
	{
		configFile: false,
		icon: 'color',
		id: 'themes',
		label: terminalSettingsMessages.pageCategoryThemes,
	},
	{
		configFile: true,
		icon: 'terminal',
		id: 'terminal',
		label: terminalSettingsMessages.pageCategoryTerminal,
	},
	{
		configFile: true,
		icon: 'worktree',
		id: 'worktrees',
		label: terminalSettingsMessages.pageCategoryWorktrees,
	},
	// Every File Bar key is on the page, so it ends without the config.toml row.
	{
		configFile: false,
		icon: 'files',
		id: 'file-bar',
		label: terminalSettingsMessages.pageCategoryFileBar,
	},
	{
		configFile: true,
		icon: 'bell',
		id: 'notifications',
		label: terminalSettingsMessages.pageCategoryNotifications,
	},
	{
		configFile: true,
		icon: 'keyboard',
		id: 'keyboard',
		label: terminalSettingsMessages.pageCategoryKeyboard,
	},
	{
		configFile: true,
		icon: 'agent',
		id: 'agents',
		label: terminalSettingsMessages.pageCategoryAgents,
		scope: terminalSettingsMessages.pageCategoryAgentsScope,
	},
	{
		configFile: false,
		icon: 'machine',
		id: 'machines',
		label: terminalSettingsMessages.pageCategoryMachines,
	},
	// Last, after every setting, as Warp places it.
	{
		configFile: false,
		icon: 'info',
		id: 'about',
		label: terminalSettingsMessages.pageCategoryAbout,
	},
];
