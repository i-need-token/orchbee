import type { ReactNode } from 'react';

import { machineColorValue } from '../../../../../../../machine-color';
import type { WorkbenchMachineMark } from '../../../../../../types/workbench-other-machines';
import styles from './CardMachine.module.css';

interface CardMachineProps {
	readonly mark: WorkbenchMachineMark;
}

/** A machine's name in its color; one no longer saved has none and takes the line's. */
export function CardMachine({ mark }: CardMachineProps): ReactNode {
	return (
		<span
			className={styles['machine']}
			style={{
				'--ob-comp-machine-color': mark.color === null ? undefined : machineColorValue(mark.color),
			}}
		>
			{mark.name}
		</span>
	);
}
