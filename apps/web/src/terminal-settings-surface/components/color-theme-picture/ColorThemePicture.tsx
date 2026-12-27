import type { TerminalColorTheme } from '@orchbee/terminal';
import type { ReactNode } from 'react';

import styles from './ColorThemePicture.module.css';

interface ColorThemePictureProps {
	/** The theme color a person chose, as this theme shows it; null leaves the theme's own. */
	readonly accent: string | null;
	readonly theme: TerminalColorTheme;
}

/**
 * The window in small, in a theme's own colors: rows on its ground, the raised one with a dot of the
 * theme color, and a sheet with a few lines of text. The attributes that dress the window in a theme
 * dress the picture alone, whatever the window wears.
 */
export function ColorThemePicture({ accent, theme }: ColorThemePictureProps): ReactNode {
	return (
		<span
			aria-hidden='true'
			className={styles['root']}
			data-color-theme={theme.id}
			data-theme={theme.polarity}
		>
			<span className={styles['rows']}>
				<span className={styles['line']} data-length='short' />
				<span className={styles['current']}>
					<span className={styles['line']} data-ink='primary' data-length='long' />
					<span
						className={styles['dot']}
						data-chosen={accent !== null || undefined}
						style={{ '--ob-comp-settings-accent-color': accent ?? undefined }}
					/>
				</span>
				<span className={styles['line']} data-length='long' />
				<span className={styles['line']} data-length='middle' />
				<span className={styles['line']} data-length='long' />
			</span>
			<span className={styles['sheet']}>
				<span className={styles['line']} data-ink='secondary' data-length='middle' />
				<span className={styles['line']} data-length='long' />
				<span className={styles['line']} data-length='full' />
				<span className={styles['line']} data-length='short' />
			</span>
		</span>
	);
}
