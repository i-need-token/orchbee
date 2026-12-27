import { terminalSettingsMessages, type MessageDescriptor } from '@orchbee/i18n';
import { resolveTerminalColorTheme, type TerminalColorTheme } from '@orchbee/terminal';

import type { TerminalAppearancePreferences } from '../../terminal-settings';
import { COLOR_THEME_NAME_MESSAGES } from '../constants/color-theme-names';
import { TERMINAL_SETTING_ENTRIES } from '../constants/terminal-setting-entries';
import type {
	TerminalColorThemeListView,
	TerminalColorThemeOptionView,
} from '../types/terminal-settings-surface';

type Polarity = TerminalColorTheme['polarity'];

interface BuildColorThemePickerViewsOptions {
	readonly colorThemes: readonly TerminalColorTheme[];
	readonly formatMessage: (descriptor: MessageDescriptor) => string;
	readonly preferences: Pick<
		TerminalAppearancePreferences,
		'applicationTheme' | 'darkTheme' | 'lightTheme'
	>;
	/** Whether the operating system asks for dark appearance now. */
	readonly systemDark: boolean;
}

const LIST_MESSAGES = {
	dark: {
		label: TERMINAL_SETTING_ENTRIES.darkTheme.label,
		note: terminalSettingsMessages.pageThemesAppliesDark,
	},
	light: {
		label: TERMINAL_SETTING_ENTRIES.lightTheme.label,
		note: terminalSettingsMessages.pageThemesAppliesLight,
	},
} as const;

/**
 * The Light theme and Dark theme lists, each of its polarity's themes. The slot's effective theme
 * is marked selected, so an id this build does not ship shows the Orchbee theme it resolves to. The
 * list the app appearance shows now is in use; under a fixed appearance the other list explains
 * when it would apply.
 */
export function buildColorThemePickerViews({
	colorThemes,
	formatMessage,
	preferences,
	systemDark,
}: BuildColorThemePickerViewsOptions): readonly TerminalColorThemeListView[] {
	const { applicationTheme } = preferences;
	const activePolarity: Polarity =
		applicationTheme === 'system' ? (systemDark ? 'dark' : 'light') : applicationTheme;
	return (['light', 'dark'] as const).map((polarity) => {
		const messages = LIST_MESSAGES[polarity];
		const slot = polarity === 'dark' ? preferences.darkTheme : preferences.lightTheme;
		const selected = resolveTerminalColorTheme(polarity, slot, colorThemes);
		return {
			inUse: polarity === activePolarity,
			label: formatMessage(messages.label),
			note:
				applicationTheme !== 'system' && polarity !== activePolarity
					? formatMessage(messages.note)
					: null,
			options: colorThemes
				.filter((theme) => theme.polarity === polarity)
				.map((theme) => colorThemeOption(theme, formatMessage)),
			polarity,
			selected: colorThemeOption(selected, formatMessage),
			selectedId: selected.id,
			settingId:
				polarity === 'dark'
					? TERMINAL_SETTING_ENTRIES.darkTheme.id
					: TERMINAL_SETTING_ENTRIES.lightTheme.id,
		};
	});
}

function colorThemeOption(
	theme: TerminalColorTheme,
	formatMessage: (descriptor: MessageDescriptor) => string,
): TerminalColorThemeOptionView {
	const name = COLOR_THEME_NAME_MESSAGES.get(theme.id);
	return { id: theme.id, name: name === undefined ? theme.id : formatMessage(name), theme };
}
