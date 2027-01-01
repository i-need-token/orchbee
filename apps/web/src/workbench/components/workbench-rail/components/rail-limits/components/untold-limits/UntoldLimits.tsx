import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import type { WorkbenchMachineMark } from '../../../../../../types/workbench-other-machines';
import type { WorkbenchPlacement } from '../../../../../../types/workbench-usage';
import type { AccountView } from '../../types/account-view';
import { LimitsHead } from '../limits-head/LimitsHead';
import { MachineAccounts } from '../machine-accounts/MachineAccounts';
import { RailEye } from '../rail-eye/RailEye';
import styles from './UntoldLimits.module.css';

interface UntoldLimitsProps {
	/** Names a machine; undefined for this computer, which goes without its name. */
	readonly markOf: (machine: WorkbenchPlacement) => WorkbenchMachineMark | undefined;
	/** The minute it is on the person's clock. */
	readonly now: number;
	/** Whether the rail shows the one ring of all these accounts. */
	readonly shown: boolean;
	readonly views: readonly AccountView[];
	/** Has the rail show that ring, or hide it; absent where each of the accounts has its own. */
	readonly onShow: (() => void) | undefined;
}

/**
 * The accounts nobody was told of, which each can be asked and given a ring of its own, below the line
 * of the one ring that stands for all of them.
 */
export function UntoldLimits({
	markOf,
	now,
	onShow,
	shown,
	views,
}: UntoldLimitsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const title = intl.formatMessage(workbenchMessages.limitsUntoldAll);
	return (
		<div aria-label={title} className={styles['root']} role='group'>
			<LimitsHead
				mark={<ProductIcon name='agent' />}
				title={title}
				tools={onShow === undefined ? null : <RailEye shown={shown} onShow={onShow} />}
			/>
			<p className={styles['hint']}>{intl.formatMessage(workbenchMessages.limitsUntoldHint)}</p>
			<div className={styles['accounts']}>
				<MachineAccounts lined={false} markOf={markOf} now={now} views={views} />
			</div>
		</div>
	);
}
