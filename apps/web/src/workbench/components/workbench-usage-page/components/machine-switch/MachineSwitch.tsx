import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { WorkbenchPlacement } from '../../../../types/workbench-usage';
import { CutName } from '../../../cut-name/CutName';
import { PageSwitch } from '../../../page-switch/PageSwitch';
import type { UsedMachine } from '../../model/usedMachines';
import styles from './MachineSwitch.module.css';

interface MachineSwitchProps {
	/** The machines that are counted; none while all are. */
	readonly chosen: ReadonlySet<string>;
	readonly machineName: (machine: WorkbenchPlacement) => string;
	/** In the order they stand in everywhere, this computer first. */
	readonly machines: readonly UsedMachine[];
	/** Counts one machine alone, or for null all of them. */
	readonly onChoose: (machine: string | null) => void;
}

/** Stands for all machines, none of which has an empty name of its own. */
const ALL = '';
/** So many names stand in the row; more would be a crowd that nobody reads. */
const MOST = 8;

/**
 * The machines that stand in sight while others are left out: the first, which is this computer, and
 * those used most of late, with what is chosen, and all in their usual order.
 */
function inSight(
	machines: readonly UsedMachine[],
	chosen: ReadonlySet<string>,
): readonly UsedMachine[] {
	const [first, ...others] = machines;
	const most = new Set(others.sort((left, right) => right.recent - left.recent).slice(0, MOST - 2));
	return machines.filter((each) => each === first || most.has(each) || chosen.has(each.machine));
}

/** Which machine the page counts. A person can have dozens, so the row holds the ones they use. */
export function MachineSwitch({
	chosen,
	machineName,
	machines,
	onChoose,
}: MachineSwitchProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [open, setOpen] = React.useState(false);
	const foldable = machines.length > MOST;
	const shown = foldable && !open ? inSight(machines, chosen) : machines;
	return (
		<div className={styles['root']}>
			<PageSwitch
				choices={[
					{ label: intl.formatMessage(usagePageMessages.machinesAll), value: ALL },
					...shown.map(({ machine }) => ({
						label: (
							<span className={styles['name']}>
								<CutName text={machineName(machine)} />
							</span>
						),
						value: machine,
					})),
				]}
				label={intl.formatMessage(usagePageMessages.listMachines)}
				value={chosen.size === 0 ? ALL : chosen}
				onChoose={(machine) => {
					setOpen(false);
					onChoose(machine === ALL ? null : machine);
				}}
			/>
			{foldable ? (
				<button
					aria-expanded={open}
					className={styles['fold']}
					type='button'
					onClick={() => setOpen(!open)}
				>
					{open
						? intl.formatMessage(usagePageMessages.listFewer)
						: intl.formatMessage(usagePageMessages.machinesMore, {
								count: machines.length - shown.length,
							})}
				</button>
			) : null}
		</div>
	);
}
