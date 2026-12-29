import type * as React from 'react';

import styles from './PageSwitch.module.css';

interface PageSwitchProps<Choice extends string> {
	readonly choices: readonly { readonly label: string; readonly value: Choice }[];
	readonly label: string;
	/** Words before the choices that each of them goes on from. */
	readonly lead?: string;
	/** What is chosen; null where that is none of these. */
	readonly value: Choice | null;
	readonly onChoose: (value: Choice) => void;
}

/** A switch between the few things a page, or a part of it, shows: all in sight, one press each. */
export function PageSwitch<Choice extends string>({
	choices,
	label,
	lead,
	onChoose,
	value,
}: PageSwitchProps<Choice>): React.ReactNode {
	return (
		<div aria-label={label} className={styles['root']} role='group'>
			{lead === undefined ? null : <span className={styles['lead']}>{lead}</span>}
			{choices.map((choice) => (
				<button
					key={choice.value}
					aria-pressed={choice.value === value}
					className={styles['choice']}
					type='button'
					onClick={() => onChoose(choice.value)}
				>
					{choice.label}
				</button>
			))}
		</div>
	);
}
