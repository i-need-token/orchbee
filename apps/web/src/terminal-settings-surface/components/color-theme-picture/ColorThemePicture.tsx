import type { TerminalColorTheme } from '@orchbee/terminal';
import type { ReactNode } from 'react';

import styles from './ColorThemePicture.module.css';

interface ColorThemePictureProps {
	/** The theme color a person chose, as this theme shows it; null leaves the theme's own. */
	readonly accent: string | null;
	readonly theme: TerminalColorTheme;
}

/**
 * The window in small, every part on the ground the theme gives it: the narrow bar, the list with its
 * current row, and on the sheet a conversation, from the person's bubble down to the input box and its
 * button in the theme color. The attributes that dress the window in a theme dress the picture alone,
 * whatever the window wears, and those that dress the window's side dress the picture's.
 */
export function ColorThemePicture({ accent, theme }: ColorThemePictureProps): ReactNode {
	const { id, polarity, side } = theme;
	const otherPolarity = polarity === 'dark' ? 'light' : 'dark';
	return (
		<span aria-hidden='true' className={styles['root']} data-color-theme={id} data-theme={polarity}>
			<span
				className={styles['side']}
				data-color-theme={side ?? undefined}
				data-theme={side === null ? undefined : otherPolarity}
			>
				<span className={styles['rail']}>
					<span className={styles['tile']} data-ink='primary' />
					<span className={styles['tile']} />
					<span className={styles['tile']} />
				</span>
				<span className={styles['list']}>
					<span className={styles['line']} data-length='middle' />
					<span className={styles['current']}>
						<span className={styles['line']} data-ink='primary' data-length='long' />
					</span>
					<span className={styles['line']} data-length='full' />
					<span className={styles['line']} data-length='middle' />
					<span className={styles['line']} data-length='long' />
				</span>
			</span>
			<span className={styles['sheet']}>
				<span className={styles['bubble']}>
					<span className={styles['line']} data-ink='primary' data-length='full' />
				</span>
				<span className={styles['line']} data-ink='secondary' data-length='full' />
				<span className={styles['line']} data-ink='secondary' data-length='middle' />
				<span className={styles['composer']}>
					<span className={styles['line']} data-length='middle' />
					<span
						className={styles['dot']}
						data-chosen={accent !== null || undefined}
						style={{ '--ob-comp-settings-accent-color': accent ?? undefined }}
					/>
				</span>
			</span>
		</span>
	);
}
