import { ACCENT_COLORS, accentColorTokens } from '@orchbee/design-tokens/accent-color';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { terminalSettingsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import { matchSearchItem, searchNames, searchTerms } from '../../../search-match';
import { useTerminalSettings, type TerminalSettingsController } from '../../../terminal-settings';
import { ACCENT_COLOR_NAME_MESSAGES } from '../../constants/accent-color-names';
import { TERMINAL_SETTING_ENTRIES } from '../../constants/terminal-setting-entries';
import { useChoiceFocus } from '../../hooks/useChoiceFocus';
import { useSetting } from '../../hooks/useSetting';
import type { TerminalColorThemeListView } from '../../types/terminal-settings-surface';
import { AccentColorPickerButton } from '../accent-color-picker-button/AccentColorPickerButton';
import { AccentColorSwatch } from '../accent-color-swatch/AccentColorSwatch';
import { SettingsGroup } from '../settings-group/SettingsGroup';
import styles from './AccentColorSettings.module.css';

const CHOICES = ['auto', ...ACCENT_COLORS.map(({ color }) => color)];

interface AccentColorSettingsProps {
	readonly controller: TerminalSettingsController;
	/** The light and the dark themes, whose own colors the first choice leaves in force. */
	readonly lists: readonly TerminalColorThemeListView[];
	readonly query: string;
}

/**
 * The theme color in one row: the themes' own first, then the ready ones and the picker, and the
 * name of the one in use at the row's end. A press applies at once, and a color that a drag through
 * the picker rests on shows on the window before the drag ends.
 */
export function AccentColorSettings({
	controller,
	lists,
	query,
}: AccentColorSettingsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { accentColor } = useTerminalSettings(controller).presented;
	const setting = useSetting(controller.userSettings, 'appearance.accent_color');
	const ready = ACCENT_COLORS.find(({ color }) => color === accentColor);
	const custom = accentColor === 'auto' || ready !== undefined ? null : accentColor;
	const focus = useChoiceFocus(CHOICES, accentColor);
	const tryOn = useMemoizedFn((color: string) => controller.previewAccentColor(color));
	const entry = TERMINAL_SETTING_ENTRIES.accentColor;
	const names = searchNames(intl, entry.label, entry.aliases);
	const found = matchSearchItem(names, searchTerms(query));
	if (!setting.supported || found === null) return null;

	const colorName = (id: (typeof ACCENT_COLORS)[number]['id']): string =>
		intl.formatMessage(ACCENT_COLOR_NAME_MESSAGES[id]);
	const themeName = intl.formatMessage(terminalSettingsMessages.pageAccentColorTheme);
	const shownName = ready === undefined ? (custom ?? themeName) : colorName(ready.id);
	const shown = lists.find((list) => list.inUse)?.selected.theme;
	const worn = (color: string): string =>
		shown === undefined ? color : accentColorTokens(color, shown)['--ob-sys-color-action-primary'];
	return (
		<SettingsGroup
			description={
				setting.failureMessage ??
				intl.formatMessage(terminalSettingsMessages.pageAccentColorDescription)
			}
			label={names.name}
			modified={setting.modified}
			settingId={entry.id}
			onRestore={setting.readOnly ? undefined : () => controller.selectAccentColor('auto')}
		>
			<div className={styles['row']} data-settings-row>
				<div
					aria-label={names.name}
					className={styles['swatches']}
					role='radiogroup'
					onBlur={focus.onBlur}
					onFocus={focus.onFocus}
					onKeyDown={focus.onKeyDown}
				>
					<AccentColorSwatch
						checked={accentColor === 'auto'}
						color={lists.map((list) => list.selected)}
						disabled={setting.readOnly}
						name={themeName}
						tabIndex={focus.stop === 'auto' ? 0 : -1}
						onChoose={() => controller.selectAccentColor('auto')}
					/>
					{ACCENT_COLORS.map(({ color, id }) => (
						<AccentColorSwatch
							checked={color === accentColor}
							color={worn(color)}
							disabled={setting.readOnly}
							key={id}
							name={colorName(id)}
							tabIndex={focus.stop === color ? 0 : -1}
							onChoose={() => controller.selectAccentColor(color)}
						/>
					))}
				</div>
				<AccentColorPickerButton
					accentColor={accentColor}
					custom={custom === null ? null : worn(custom)}
					disabled={setting.readOnly}
					name={intl.formatMessage(terminalSettingsMessages.pageAccentColorCustom)}
					onRestingColor={tryOn}
					onSettledColor={(color) => controller.selectAccentColor(color)}
				/>
				<span className={styles['name']}>{shownName}</span>
			</div>
		</SettingsGroup>
	);
}
