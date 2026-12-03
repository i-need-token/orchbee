import type { ReactNode } from 'react';

import { machineColorValue } from '../../../machine-color';
import type { WorkbenchMachineMark } from '../../types/workbench-other-machines';
import styles from './WorkbenchMachineMarkText.module.css';

/** The characters a shortened machine name keeps at its end. */
const KEPT_END = 3;

interface WorkbenchMachineMarkTextProps {
	/** Beside a glyph, the mark sits on the glyph's center line, as the title it follows does (G19). */
	readonly besideGlyph?: boolean | undefined;
	readonly mark: WorkbenchMachineMark;
}

/**
 * `@` and a machine's name after a title, in the machine's color and the regular weight of the line
 * it stands in, as the TUI writes the machine a level runs on. A mark without a machine color, this
 * computer's or a machine no longer saved, is `data-plain` and takes the line's color; where the
 * title's color differs from its line's, the place that shows both gives the mark the title's.
 * Short of room the mark gives way before the title: a name over twelve characters shortens
 * first, in its middle, so that `@`, an ellipsis and its last three characters stay, and only then
 * does the title shorten.
 */
export function WorkbenchMachineMarkText({
	besideGlyph = false,
	mark,
}: WorkbenchMachineMarkTextProps): ReactNode {
	const characters = [...mark.name];
	const head = characters.slice(0, -KEPT_END).join('');
	return (
		<span
			className={styles['mark']}
			data-beside-glyph={besideGlyph || undefined}
			data-plain={mark.color === null ? '' : undefined}
			data-shortens={head === '' ? undefined : ''}
			data-slot='workbench-machine-mark'
			style={{
				'--ob-comp-machine-color': mark.color === null ? undefined : machineColorValue(mark.color),
			}}
		>
			<span className={styles['head']}>@{head}</span>
			<span className={styles['end']}>{characters.slice(-KEPT_END).join('')}</span>
		</span>
	);
}
