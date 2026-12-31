import { useOrchbeeIntl } from '@orchbee/i18n';
import type * as React from 'react';

import { formatWorkbenchAgentProvider } from '../../../../../../utils/workbench-agent-names';
import { LimitMeter } from '../../../../../limit-meter/LimitMeter';
import { isLimitScarce } from '../../../../../limit-meter/utils/isLimitScarce';
import {
	formatAllowance,
	formatReset,
} from '../../../../../workbench-usage-page/utils/time-format';
import { formatShare } from '../../../../../workbench-usage-page/utils/usage-format';
import { ringHalf } from '../../model/limit-accounts';
import type { AccountView } from '../../types/account-view';
import { accountAge, accountNote, planName } from '../../utils/limit-words';
import { AccountHead } from '../account-head/AccountHead';
import styles from './AccountRows.module.css';

interface AccountRowsProps {
	/** Whether its Agent has no other account on its machine, and so is name enough for it. */
	readonly alone: boolean;
	/** The minute it is on the person's clock. */
	readonly now: number;
	readonly view: AccountView;
}

/**
 * An account among many: a line that says whose it is and one for each allowance, in the columns that
 * all accounts of the list share. How old its numbers are is said by itself once they are, and else as
 * the person points at the account.
 */
export function AccountRows({ alone, now, view }: AccountRowsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { account, asking, shown } = view;
	const { agent, name, parts } = account;
	const product = formatWorkbenchAgentProvider(intl, agent);
	const plan = planName(account);
	const age = accountAge(intl, account, now);
	const quiet = age?.isFresh === true ? '' : undefined;
	const note = accountNote(intl, account, asking);
	return (
		<section aria-label={`${product} ${name}`} className={styles['root']}>
			<AccountHead title={alone ? product : name} view={view}>
				{plan === null ? null : (
					<span className={styles['plan']}>
						<span>
							{plan}
							{age === null ? null : (
								<span className={styles['age']} data-quiet={quiet}>
									·
								</span>
							)}
						</span>
					</span>
				)}
				{age === null ? null : (
					<span className={styles['age']} data-quiet={quiet}>
						{age.words}
					</span>
				)}
			</AccountHead>
			{parts.map(({ models, windows }, part) => (
				<div key={models ?? ''} className={styles['part']}>
					{models === null ? null : <span className={styles['models']}>{models}</span>}
					{windows.map((window, place) => {
						const { minutes, span, used } = window;
						return (
							<div
								key={minutes}
								className={styles['limit']}
								data-scarce={isLimitScarce(used) ? '' : undefined}
							>
								<span>{formatAllowance(intl, minutes)}</span>
								<LimitMeter
									half={shown ? ringHalf(account, part, place) : undefined}
									now={now}
									window={window}
								/>
								<span className={styles['share']}>{formatShare(intl, used)}</span>
								<span>{span === null ? null : formatReset(intl, span.to, now)}</span>
							</div>
						);
					})}
				</div>
			))}
			{note === null ? null : (
				<p className={styles['note']} role='status'>
					{note}
				</p>
			)}
		</section>
	);
}
