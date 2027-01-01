import type * as React from 'react';

import { machineColorValue } from '../../../../../../../machine-color';
import type { WorkbenchMachineMark } from '../../../../../../types/workbench-other-machines';
import type { WorkbenchPlacement } from '../../../../../../types/workbench-usage';
import type { AccountView } from '../../types/account-view';
import { AccountRows } from '../account-rows/AccountRows';
import styles from './MachineAccounts.module.css';

interface MachineAccountsProps {
	/** Whether a line parts the accounts, as they take several lines each. */
	readonly lined: boolean;
	/** Names a machine; undefined for this computer, which goes without its name. */
	readonly markOf: (machine: WorkbenchPlacement) => WorkbenchMachineMark | undefined;
	/** The minute it is on the person's clock. */
	readonly now: number;
	/** The accounts, those of one machine after those of another. */
	readonly views: readonly AccountView[];
}

/** Accounts with what each may still use, below the name of the machine it is on. */
export function MachineAccounts({
	lined,
	markOf,
	now,
	views,
}: MachineAccountsProps): React.ReactNode {
	const machines = [...new Set(views.map(({ account }) => account.machine))];
	return (
		<div className={styles['root']} data-lined={lined || undefined}>
			{machines.map((machine) => {
				const mark = markOf(machine);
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
						{views
							.filter(({ account }) => account.machine === machine)
							.map((view) => (
								<AccountRows key={view.account.keys[0]} now={now} view={view} />
							))}
					</div>
				);
			})}
		</div>
	);
}
