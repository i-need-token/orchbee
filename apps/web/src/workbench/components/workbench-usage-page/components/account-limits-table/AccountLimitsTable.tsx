import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { LimitsAsking } from '../../../../types/workbench-limits';
import type { WorkbenchMachineMark } from '../../../../types/workbench-other-machines';
import type { WorkbenchPlacement } from '../../../../types/workbench-usage';
import type { AccountLine, AskableAccount } from '../../model/account-lines';
import { inOrder } from '../../model/inOrder';
import { AccountRowGroup } from './components/account-row-group/AccountRowGroup';
import type { AccountCycle } from './types/account-cycle';
import styles from './AccountLimitsTable.module.css';

interface AccountLimitsTableProps {
	/** What became of the presses on refresh, by the keys of the accounts. */
	readonly asked: ReadonlyMap<string, LimitsAsking>;
	/** Whether the person can see the page. */
	readonly inSight: boolean;
	/** The accounts, the ones nearest to an end first and those nobody was told of last. */
	readonly lines: readonly AccountLine[];
	/** Names a machine other than this computer. */
	readonly machineMark: (machine: WorkbenchPlacement) => WorkbenchMachineMark | null;
	/** The minute it is on the person's clock. */
	readonly now: number;
	/** The cycle that the page shows. */
	readonly shown: AccountCycle | null;
	/** Has an account's Agent say once what it may still use. */
	readonly onAsk: (account: AskableAccount) => void;
	readonly onShow: (cycle: AccountCycle) => void;
}

const FIRST_ACCOUNTS = 3;

/**
 * What every account may still use, with a line for each limit. However much the answer to a press on
 * refresh changes, no account moves from under the pointer: they keep their places until the page is
 * out of sight.
 */
export function AccountLimitsTable({
	asked,
	inSight,
	lines,
	machineMark,
	now,
	onAsk,
	onShow,
	shown,
}: AccountLimitsTableProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const heading = React.useId();
	const [open, setOpen] = React.useState(false);
	/** The keys of the accounts as they stood at the last press on refresh. */
	const [order, setOrder] = React.useState<readonly string[]>([]);
	if (!inSight && order.length > 0) setOrder([]);
	if (lines.length === 0) return null;
	const all = inOrder(lines, order);
	const foldable = all.length > FIRST_ACCOUNTS + 1;
	return (
		<section aria-labelledby={heading} className={styles['root']}>
			<h3 className={styles['title']} id={heading}>
				{intl.formatMessage(usagePageMessages.quota)}
			</h3>
			<div aria-labelledby={heading} className={styles['table']} role='table'>
				{all.slice(0, foldable && !open ? FIRST_ACCOUNTS : all.length).map((line) => {
					const { agent, asks, keys, machine } = line;
					return (
						<AccountRowGroup
							key={keys[0]}
							alone={all.every((other) => other === line || other.agent !== agent)}
							asking={keys.map((key) => asked.get(key)).find((state) => state !== undefined)}
							line={line}
							mark={machineMark(machine)}
							now={now}
							shown={shown}
							onAsk={
								asks === null
									? undefined
									: () => {
											setOrder(all.flatMap((each) => each.keys));
											onAsk(asks);
										}
							}
							onShow={onShow}
						/>
					);
				})}
			</div>
			{foldable ? (
				<button
					aria-expanded={open}
					className={styles['fold']}
					type='button'
					onClick={() => setOpen(!open)}
				>
					{open
						? intl.formatMessage(usagePageMessages.listFewer)
						: intl.formatMessage(usagePageMessages.quotaAll, { count: all.length })}
				</button>
			) : null}
		</section>
	);
}
