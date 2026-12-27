import type { ReactElement } from 'react';

import type { DesktopWindowTheme } from '../../../../../desktop-window/DesktopWindow';
import { DARK_THEMES, LIGHT_THEMES } from './color-themes';
import { ThemeCard } from './components/theme-card/ThemeCard';
import { ThemedWindow } from './components/themed-window/ThemedWindow';
import styles from './ThemesPicture.module.css';

// The themes the window shows a slice of each in, from day to night.
const SLICES: readonly DesktopWindowTheme[] = [
	{ polarity: 'light' },
	{ polarity: 'light', name: 'mint' },
	{ polarity: 'light', name: 'lilac' },
	{ polarity: 'dark', name: 'plum' },
	{ polarity: 'dark', name: 'midnight' },
	{ polarity: 'dark', name: 'pine' },
];

/**
 * One window of the desktop application in six color themes, a slanted slice in each, over a card for
 * each of the twenty. A press on a card shows the whole window in that theme, and a second press the
 * slices again (`activateThemes`); without script the cards only show their themes. The window is a
 * picture labelled by `label`.
 */
export function ThemesPicture({ label }: { label: string }): ReactElement {
	return (
		<div data-themes=''>
			<div className={styles['window']} role='img' aria-label={label}>
				{SLICES.map((theme) => (
					<div className={styles['slice']} key={theme.name ?? theme.polarity} data-themes-slice=''>
						<ThemedWindow label={label} theme={theme} />
					</div>
				))}
			</div>
			<ul className={styles['themes']}>
				{[...LIGHT_THEMES, ...DARK_THEMES].map((theme) => (
					<li key={theme.label.id}>
						<ThemeCard theme={theme} />
					</li>
				))}
			</ul>
		</div>
	);
}
