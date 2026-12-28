import type { ReactElement } from 'react';

import type { DesktopWindowTheme } from '../../../../../desktop-window/DesktopWindow';
import { DARK_THEMES, LIGHT_THEMES } from './color-themes';
import { AccentColorRow } from './components/accent-color-row/AccentColorRow';
import { ThemeCard } from './components/theme-card/ThemeCard';
import { ThemedWindow } from './components/themed-window/ThemedWindow';
import styles from './ThemesPicture.module.css';

// The themes the window shows a slice of each in, light ones as the page around it.
const SLICES: readonly DesktopWindowTheme[] = [
	{ polarity: 'light' },
	{ polarity: 'light', name: 'mint' },
	{ polarity: 'light', name: 'sky' },
	{ polarity: 'light', name: 'lilac' },
	{ polarity: 'light', name: 'blush' },
	{ polarity: 'light', name: 'peach' },
];

/**
 * One window of the desktop application in six color themes, a slanted slice in each, over the theme
 * colors and a card for each of the twenty themes. A press on a card shows the whole window in that
 * theme, one on a color colors every theme with it, and a second press takes either back
 * (`activateThemes`); without script the colors and the cards only show what there is. The window is
 * a picture labelled by `label`.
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
			<AccentColorRow />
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
