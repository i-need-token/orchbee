import type { ReactNode } from 'react';

import { keepOverlayKeys } from '../../utils/overlay-keys';
import styles from './OverlayChoice.module.css';

interface OverlayChoiceProps<Choice extends string> {
	/** The one that holds; null while neither does. */
	readonly chosen: Choice | null;
	readonly choices: readonly {
		readonly choice: Choice;
		readonly label: string;
		/** Its accessible name, where the label is too short to be one. */
		readonly name?: string;
	}[];
	/** What the choice is about, for assistive technology. */
	readonly label: string;
	readonly onChoose: (choice: Choice) => void;
	readonly slot: string;
}

/**
 * A choice of two, side by side in words with the one that holds filled, so that a person who sees one
 * knows of the other.
 */
export function OverlayChoice<Choice extends string>({
	choices,
	chosen,
	label,
	slot,
	onChoose,
}: OverlayChoiceProps<Choice>): ReactNode {
	return (
		<div aria-label={label} className={styles['root']} data-slot={slot} role='group'>
			{choices.map(({ choice, label: text, name }) => (
				<button
					aria-label={name}
					aria-pressed={choice === chosen}
					className={styles['choice']}
					key={choice}
					type='button'
					onClick={() => {
						if (choice !== chosen) onChoose(choice);
					}}
					onMouseDown={keepOverlayKeys}
				>
					{text}
				</button>
			))}
		</div>
	);
}
