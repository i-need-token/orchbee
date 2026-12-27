import type { ReactElement } from 'react';

import styles from './MachineMark.module.css';

/** The colors the product gives saved machines, by their names in its palette. */
type MachineColor =
	| 'blue'
	| 'brown'
	| 'cyan'
	| 'grey'
	| 'indigo'
	| 'magenta'
	| 'pink'
	| 'purple'
	| 'sky'
	| 'slate'
	| 'teal'
	| 'violet';

/** Another computer the person added: its name and the color it got. */
export interface Machine {
	readonly name: string;
	readonly color: MachineColor;
}

/**
 * `@` and the name of the computer a level runs on, where that is not the one the level above it runs
 * on, in the computer's color and the type of the line it stands in, on the center line of the row's
 * glyph. What runs on this computer carries no mark.
 */
export function MachineMark({ machine }: { machine: Machine }): ReactElement {
	return (
		<span className={styles['mark']} data-color={machine.color}>
			@{machine.name}
		</span>
	);
}
