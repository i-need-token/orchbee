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

/** A machine a level runs on: its name, and its color where it is a saved machine. This computer,
 * `local`, has none. */
export interface Machine {
	readonly name: string;
	readonly color?: MachineColor;
}

/**
 * `@` and a machine's name after a title, as the product marks the machine a level runs on: in the
 * machine's color and the type of the line it stands in, or plain, in the line's color, for this
 * computer. It keeps its room up to twelve characters, so the title gives way first. Beside a glyph
 * (`besideGlyph`) it sits on the glyph's center line, as the title it follows does.
 */
export function MachineMark({
	machine,
	besideGlyph = false,
}: {
	machine: Machine;
	besideGlyph?: boolean;
}): ReactElement {
	return (
		<span
			className={styles['mark']}
			data-color={machine.color}
			data-beside-glyph={besideGlyph ? '' : undefined}
		>
			@{machine.name}
		</span>
	);
}
