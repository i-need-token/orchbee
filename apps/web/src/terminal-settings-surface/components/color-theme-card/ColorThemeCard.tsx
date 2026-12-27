import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { TerminalColorThemeOptionView } from '../../types/terminal-settings-surface';
import { ColorThemePicture } from '../color-theme-picture/ColorThemePicture';
import styles from './ColorThemeCard.module.css';

interface ColorThemeCardProps {
	/** The theme color a person chose, as this theme shows it; null leaves the theme's own. */
	readonly accent: string | null;
	readonly checked: boolean;
	readonly disabled: boolean;
	readonly option: TerminalColorThemeOptionView;
	readonly tabIndex: number;
	readonly onChoose: () => void;
}

/** One theme to choose: its picture, and its name below with a check on the one in the slot. */
export function ColorThemeCard({
	accent,
	checked,
	disabled,
	option,
	tabIndex,
	onChoose,
}: ColorThemeCardProps): ReactNode {
	return (
		<button
			aria-checked={checked}
			className={styles['root']}
			disabled={disabled}
			role='radio'
			tabIndex={tabIndex}
			type='button'
			onClick={onChoose}
		>
			<span className={styles['picture']}>
				<ColorThemePicture accent={accent} theme={option.theme} />
			</span>
			<span className={styles['caption']}>
				<span className={styles['name']}>{option.name}</span>
				{checked ? (
					<span className={styles['check']}>
						<ProductIcon name='check' />
					</span>
				) : null}
			</span>
		</button>
	);
}
