import { useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import type { NamedColorTheme } from '../../color-themes';
import styles from './ThemeCard.module.css';

/** One color theme as the product's settings offer it: the window in small in the theme's own colors, with
 * rows on its ground, the raised one with a dot of the accent color, and a sheet with a few lines of
 * text, over the theme's name. */
export function ThemeCard({
	theme: { label, name, polarity },
}: {
	theme: NamedColorTheme;
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<button
			className={styles['card']}
			type='button'
			disabled
			aria-pressed='false'
			data-themes-choice={polarity}
			data-themes-name={name}
		>
			<span className={styles['picture']} data-theme={polarity} data-color-theme={name}>
				<span className={styles['window']}>
					<span className={styles['rows']}>
						<span className={styles['line']} data-length='short' />
						<span className={styles['current']}>
							<span className={styles['line']} data-ink='primary' data-length='long' />
							<span className={styles['dot']} />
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
			</span>
			<span className={styles['name']}>{t(label)}</span>
		</button>
	);
}
