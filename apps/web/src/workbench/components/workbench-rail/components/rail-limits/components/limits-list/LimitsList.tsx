import * as React from 'react';

import type { WorkbenchMachineMark } from '../../../../../../types/workbench-other-machines';
import type { WorkbenchPlacement } from '../../../../../../types/workbench-usage';
import { useUntoldViews } from '../../hooks/useUntoldViews';
import type { AccountView } from '../../types/account-view';
import { MachineAccounts } from '../machine-accounts/MachineAccounts';
import { UntoldLimits } from '../untold-limits/UntoldLimits';
import styles from './LimitsList.module.css';

interface LimitsListProps {
	/** Names a machine; undefined for this computer, which goes without its name. */
	readonly markOf: (machine: WorkbenchPlacement) => WorkbenchMachineMark | undefined;
	/** The minute it is on the person's clock. */
	readonly now: number;
	/** Whether it opens at the accounts nobody was told of. */
	readonly startsUntold: boolean;
	/** Whether the rail shows the one ring of those. */
	readonly untoldShown: boolean;
	/** The accounts, those of one machine after those of another. */
	readonly views: readonly AccountView[];
	/** Has the rail show that ring, or hide it; absent where each of them has its own. */
	readonly onShowUntold: (() => void) | undefined;
}

/**
 * Every account with what it may still use, below the name of the machine it is on, and after them
 * those nobody was told of.
 */
export function LimitsList({
	markOf,
	now,
	onShowUntold,
	startsUntold,
	untoldShown,
	views,
}: LimitsListProps): React.ReactNode {
	const { told, untold } = useUntoldViews(views);
	const reference = React.useRef<HTMLDivElement>(null);
	const untoldReference = React.useRef<HTMLDivElement>(null);
	React.useLayoutEffect(() => {
		const [list, last] = [reference.current, untoldReference.current];
		if (startsUntold && list !== null && last !== null) list.scrollTop = last.offsetTop;
	}, [startsUntold]);
	return (
		<div ref={reference} className={styles['root']}>
			{told.length === 0 ? null : <MachineAccounts lined markOf={markOf} now={now} views={told} />}
			{untold.length === 0 ? null : (
				<div ref={untoldReference} className={styles['untold']}>
					<UntoldLimits
						markOf={markOf}
						now={now}
						shown={untoldShown}
						views={untold}
						onShow={onShowUntold}
					/>
				</div>
			)}
		</div>
	);
}
