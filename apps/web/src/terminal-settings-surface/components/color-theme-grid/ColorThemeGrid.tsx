import { accentColorTokens } from '@orchbee/design-tokens/accent-color';
import { terminalSettingsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useMemo, type ReactNode } from 'react';

import { useChoiceFocus } from '../../hooks/useChoiceFocus';
import type { TerminalColorThemeListView } from '../../types/terminal-settings-surface';
import { ColorThemeCard } from '../color-theme-card/ColorThemeCard';
import styles from './ColorThemeGrid.module.css';

interface ColorThemeGridProps {
	/** The theme color shown now, `auto` or `#rrggbb`, which every picture's dot wears. */
	readonly accentColor: string;
	readonly disabled: boolean;
	readonly list: TerminalColorThemeListView;
	readonly onChoose: (themeId: string) => void;
}

/** One polarity's themes as pictures, ours first and the classics under a heading of their own. */
export function ColorThemeGrid({
	accentColor,
	disabled,
	list,
	onChoose,
}: ColorThemeGridProps): ReactNode {
	const intl = useOrchbeeIntl();
	const accents = useMemo(
		() =>
			new Map(
				list.options.map(({ id, theme }) => [
					id,
					accentColor === 'auto'
						? null
						: accentColorTokens(accentColor, theme)['--ob-sys-color-action-primary'],
				]),
			),
		[accentColor, list.options],
	);
	const own = list.options.filter((option) => option.theme.group !== 'classic');
	const classics = list.options.filter((option) => option.theme.group === 'classic');
	const focus = useChoiceFocus(
		[...own, ...classics].map((option) => option.id),
		list.selectedId,
	);
	const cards = (options: typeof own): ReactNode => (
		<div className={styles['grid']}>
			{options.map((option) => (
				<ColorThemeCard
					accent={accents.get(option.id) ?? null}
					checked={option.id === list.selectedId}
					disabled={disabled}
					key={option.id}
					option={option}
					tabIndex={focus.stop === option.id ? 0 : -1}
					onChoose={() => onChoose(option.id)}
				/>
			))}
		</div>
	);
	return (
		<div
			aria-label={list.label}
			className={styles['root']}
			data-settings-row
			role='radiogroup'
			onBlur={focus.onBlur}
			onFocus={focus.onFocus}
			onKeyDown={focus.onKeyDown}
		>
			{cards(own)}
			{classics.length === 0 ? null : (
				<>
					<h3 className={styles['heading']}>
						{intl.formatMessage(terminalSettingsMessages.pageThemesClassics)}
					</h3>
					{cards(classics)}
				</>
			)}
		</div>
	);
}
