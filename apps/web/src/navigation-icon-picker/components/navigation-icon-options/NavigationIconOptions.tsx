import type { ReactNode } from 'react';

import { NavigationIcon, type NavigationIconView } from '../../../navigation-icon';
import { useChoiceKeys } from '../../hooks/useChoiceKeys';
import styles from './NavigationIconOptions.module.css';

/** The pictures in each row. */
const COLUMNS = 8;

/** One picture a person may choose. */
interface NavigationIconOption {
	readonly id: string;
	/** What assistive technology reads for it. */
	readonly name: string;
	readonly view: NavigationIconView;
}

/** Brings the chosen picture into sight where its page opens on it or a choice lands outside. */
function reveal(element: HTMLElement | null): void {
	element?.scrollIntoView({ block: 'nearest' });
}

interface NavigationIconOptionsProps {
	readonly chosen: string | null;
	readonly label: string;
	/**
	 * How each picture stands until it is chosen. `plain`: in the color of the text, as symbols do,
	 * which are told apart by their lines. `colored`: in the icon's color, as shapes do, which are
	 * forms of that color.
	 */
	readonly look: 'colored' | 'plain';
	readonly onChoose: (id: string) => void;
	readonly options: readonly NavigationIconOption[];
}

/**
 * The pictures of one kind in rows of eight, which scroll where there are more than fit. The chosen
 * one stands on a marked cell, and among plain ones it alone is in the icon's color.
 */
export function NavigationIconOptions({
	chosen,
	label,
	look,
	onChoose,
	options,
}: NavigationIconOptionsProps): ReactNode {
	const onKeyDown = useChoiceKeys(COLUMNS);
	// Tab enters at the chosen picture, and at the first where none of these is chosen.
	const entry = options.some((option) => option.id === chosen) ? chosen : options[0]?.id;
	return (
		<div aria-label={label} className={styles['root']} role='radiogroup' onKeyDown={onKeyDown}>
			{options.map((option) => {
				const checked = option.id === chosen;
				return (
					<button
						key={option.id}
						ref={checked ? reveal : undefined}
						aria-checked={checked}
						aria-label={option.name}
						className={styles['option']}
						role='radio'
						tabIndex={option.id === entry ? 0 : -1}
						title={option.name}
						type='button'
						onClick={() => onChoose(option.id)}
					>
						<NavigationIcon plain={look === 'plain' && !checked} size='option' view={option.view} />
					</button>
				);
			})}
		</div>
	);
}
