import { accentColorTokens } from '@orchbee/design-tokens/accent-color';
import { terminalSettingsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Fragment, useMemo, type ReactNode } from 'react';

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

/** The groups of the page in their order, each under a heading of its own. */
const GROUPS = [
	{ group: 'neutral', heading: terminalSettingsMessages.pageThemesNeutral },
	{ group: 'tinted', heading: terminalSettingsMessages.pageThemesTinted },
	{ group: 'classic', heading: terminalSettingsMessages.pageThemesClassics },
] as const;

/** One polarity's themes as pictures: ours, the quiet ones before the tinted, then the classics. */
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
	const groups = GROUPS.map(({ group, heading }) => ({
		heading,
		options: list.options.filter((option) => option.theme.group === group),
	})).filter(({ options }) => options.length > 0);
	const focus = useChoiceFocus(
		groups.flatMap(({ options }) => options.map((option) => option.id)),
		list.selectedId,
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
			{groups.map(({ heading, options }) => (
				<Fragment key={heading.id}>
					<h3 className={styles['heading']}>{intl.formatMessage(heading)}</h3>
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
				</Fragment>
			))}
		</div>
	);
}
