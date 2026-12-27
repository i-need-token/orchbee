import { terminalSettingsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import * as React from 'react';

import { matchSearchItem, searchNames, searchTerms } from '../../../search-match';
import { useTerminalSettings, type TerminalSettingsController } from '../../../terminal-settings';
import { TERMINAL_SETTING_ENTRIES } from '../../constants/terminal-setting-entries';
import { useSetting } from '../../hooks/useSetting';
import { useSystemPrefersDark } from '../../hooks/useSystemPrefersDark';
import { buildColorThemePickerViews } from '../../utils/buildColorThemePickerViews';
import { AccentColorSettings } from '../accent-color-settings/AccentColorSettings';
import { ColorThemeGrid } from '../color-theme-grid/ColorThemeGrid';
import { SettingsGroup } from '../settings-group/SettingsGroup';
import styles from './ThemeSettings.module.css';

interface ThemeSettingsProps {
	readonly controller: TerminalSettingsController;
	readonly query: string;
}

/**
 * The theme color, then one group per polarity with a picture of each theme, of which a press puts
 * one into the polarity's slot. The group the app appearance shows now is tagged in use. Each also
 * opens its list over the window, which Settings covers, to try the themes on it.
 */
export function ThemeSettings({ controller, query }: ThemeSettingsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { presented } = useTerminalSettings(controller);
	const systemDark = useSystemPrefersDark();
	const light = useSetting(controller.userSettings, 'appearance.light_theme');
	const dark = useSetting(controller.userSettings, 'appearance.dark_theme');
	const { applicationTheme, darkTheme, lightTheme } = presented;
	const lists = React.useMemo(
		() =>
			buildColorThemePickerViews({
				colorThemes: controller.colorThemes,
				formatMessage: (descriptor) => intl.formatMessage(descriptor),
				preferences: { applicationTheme, darkTheme, lightTheme },
				systemDark,
			}),
		[applicationTheme, controller.colorThemes, darkTheme, intl, lightTheme, systemDark],
	);
	const groups = lists.flatMap((list) => {
		const entry =
			list.polarity === 'dark'
				? TERMINAL_SETTING_ENTRIES.darkTheme
				: TERMINAL_SETTING_ENTRIES.lightTheme;
		const names = searchNames(intl, entry.label);
		const found = matchSearchItem(
			{
				aliases: list.options.map((option) => option.name),
				alternateName: names.alternateName,
				name: list.label,
			},
			searchTerms(query),
		);
		if (found === null) return [];
		const slot = list.polarity === 'dark' ? dark : light;
		return [
			<SettingsGroup
				action={
					<Button
						aria-haspopup='dialog'
						className={styles['preview']}
						data-color-theme-trigger={list.polarity}
						disabled={slot.readOnly}
						size='xs'
						variant='ghost'
						onClick={() => controller.openColorThemePicker(list.polarity)}
					>
						{intl.formatMessage(terminalSettingsMessages.pageThemesPreview)}
					</Button>
				}
				description={slot.failureMessage ?? list.note}
				key={list.settingId}
				label={list.label}
				modified={slot.modified}
				pictures
				settingId={list.settingId}
				tag={list.inUse ? intl.formatMessage(terminalSettingsMessages.pageThemesInUse) : null}
				onRestore={slot.readOnly ? undefined : slot.restore}
			>
				<ColorThemeGrid
					accentColor={presented.accentColor}
					disabled={slot.readOnly}
					list={list}
					onChoose={(themeId) => controller.selectColorTheme(list.polarity, themeId)}
				/>
			</SettingsGroup>,
		];
	});
	return (
		<>
			<AccentColorSettings controller={controller} lists={lists} query={query} />
			{groups}
		</>
	);
}
