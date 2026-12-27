import { Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { TerminalColorThemeOptionView } from '../../types/terminal-settings-surface';
import styles from './AccentColorSwatch.module.css';

interface AccentColorSwatchProps {
	readonly checked: boolean;
	/** The color as the theme on show wears it, or the themes whose own color each half shows. */
	readonly color: string | readonly TerminalColorThemeOptionView[];
	readonly disabled: boolean;
	readonly name: string;
	readonly tabIndex: number;
	readonly onChoose: () => void;
}

/** One theme color to choose, as a disc whose name is its tooltip. */
export function AccentColorSwatch({
	checked,
	color,
	disabled,
	name,
	tabIndex,
	onChoose,
}: AccentColorSwatchProps): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						aria-checked={checked}
						aria-label={name}
						className={styles['root']}
						disabled={disabled}
						role='radio'
						tabIndex={tabIndex}
						type='button'
						onClick={onChoose}
					>
						{typeof color === 'string' ? (
							<span
								className={styles['disc']}
								style={{ '--ob-comp-settings-accent-color': color }}
							/>
						) : (
							<span className={styles['disc']} data-halves>
								{color.map(({ id, theme }) => (
									<span
										className={styles['half']}
										data-color-theme={id}
										data-theme={theme.polarity}
										key={id}
									/>
								))}
							</span>
						)}
					</button>
				}
			/>
			<TooltipContent side='top'>{name}</TooltipContent>
		</Tooltip>
	);
}
