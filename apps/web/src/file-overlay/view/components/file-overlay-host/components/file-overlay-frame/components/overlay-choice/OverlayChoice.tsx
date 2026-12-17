import type { ReactNode } from 'react';

import { keepFrameKeys, type FrameKeysArea } from '../../../../../../../../floating-frame';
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
	/** Where a press leaves the keys; the overlay's frame the choice is in when absent. */
	readonly keysArea?: FrameKeysArea | undefined;
	/** What the choice is about, for assistive technology. */
	readonly label: string;
	readonly onChoose: (choice: Choice) => void;
	/** The size of the icon buttons it stands beside. */
	readonly size: 'icon-sm' | 'icon-xs';
	readonly slot: string;
}

/**
 * A choice of two, side by side in words with the one that holds filled, so that a person who sees one
 * knows of the other.
 */
export function OverlayChoice<Choice extends string>({
	choices,
	chosen,
	keysArea,
	label,
	size,
	slot,
	onChoose,
}: OverlayChoiceProps<Choice>): ReactNode {
	return (
		<div
			aria-label={label}
			className={styles['root']}
			data-size={size}
			data-slot={slot}
			role='group'
		>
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
					onMouseDown={(event) => keepFrameKeys(event, keysArea)}
				>
					{text}
				</button>
			))}
		</div>
	);
}
