import type * as React from 'react';

import { machineColorValue } from '../../../../../../../machine-color';
import type { WorkbenchMachineMark } from '../../../../../../types/workbench-other-machines';
import type { WorkbenchPlacement } from '../../../../../../types/workbench-usage';
import type { AccountView } from '../../types/account-view';
import { AccountRows } from '../account-rows/AccountRows';
import styles from './LimitsList.module.css';

interface LimitsListProps {
	/** Names a machine; undefined for this computer, which goes without its name. */
	readonly markOf: (machine: WorkbenchPlacement) => WorkbenchMachineMark | undefined;
	/** The minute it is on the person's clock. */
	readonly now: number;
	/** The accounts, those of one machine after those of another. */
	readonly views: readonly AccountView[];
}

/** Every account with what it may still use, below the name of the machine it is on. */
export function LimitsList({ markOf, now, views }: LimitsListProps): React.ReactNode {
	const machines = [...new Set(views.map(({ account }) => account.machine))];
	return (
		<div className={styles['root']}>
			<div className={styles['machines']}>
				{machines.map((machine) => {
					const mark = markOf(machine);
					const there = views.filter(({ account }) => account.machine === machine);
					return (
						<div key={machine} aria-label={mark?.name} className={styles['machine']} role='group'>
							{mark === undefined ? null : (
								<div
									className={styles['name']}
									style={{
										'--ob-comp-machine-color':
											mark.color === null ? undefined : machineColorValue(mark.color),
									}}
								>
									{`@${mark.name}`}
								</div>
							)}
							{there.map((view) => (
								<AccountRows
									key={view.account.keys[0]}
									alone={there.every(
										(other) => other === view || other.account.agent !== view.account.agent,
									)}
									now={now}
									view={view}
								/>
							))}
						</div>
					);
				})}
			</div>
		</div>
	);
}
