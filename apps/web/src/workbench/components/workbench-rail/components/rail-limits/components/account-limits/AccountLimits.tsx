import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type * as React from 'react';

import type { WorkbenchMachineMark } from '../../../../../../types/workbench-other-machines';
import { formatWorkbenchAgentProvider } from '../../../../../../utils/workbench-agent-names';
import { LimitMeter } from '../../../../../limit-meter/LimitMeter';
import { isLimitScarce } from '../../../../../limit-meter/utils/isLimitScarce';
import { usedUpAt } from '../../../../../limit-meter/utils/usedUpAt';
import { limitsAge, limitsRefusal, planName } from '../../../../../limit-refresh/utils/limit-words';
import {
	formatAllowance,
	formatReset,
} from '../../../../../workbench-usage-page/utils/time-format';
import { WorkbenchMachineMarkText } from '../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import { formatShare } from '../../../../../workbench-usage-page/utils/usage-format';
import { ringHalf } from '../../model/limit-accounts';
import type { AccountView } from '../../types/account-view';
import { AccountHead } from '../account-head/AccountHead';
import styles from './AccountLimits.module.css';

interface AccountLimitsProps {
	/** Names the machine it is used on; absent for this computer. */
	readonly machineMark: WorkbenchMachineMark | undefined;
	/** The minute it is on the person's clock. */
	readonly now: number;
	readonly view: AccountView;
}

/**
 * Everything one account may still use: whose it is, how old that is, and a meter for each allowance,
 * with those of single models after what all share.
 */
export function AccountLimits({ machineMark, now, view }: AccountLimitsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { account, asking, shown } = view;
	const { agent, name, parts, plan, told } = account;
	const product = formatWorkbenchAgentProvider(intl, agent);
	const age = limitsAge(intl, told, now);
	const untold =
		asking?.kind === 'asking'
			? intl.formatMessage(workbenchMessages.limitsAsking, { agent: product })
			: intl.formatMessage(workbenchMessages.limitsUntold);
	const note = limitsRefusal(intl, account, asking) ?? (parts.length === 0 ? untold : null);
	return (
		<section aria-label={`${product} ${name}`} className={styles['root']} data-limits-of=''>
			<AccountHead title={product} view={view}>
				{machineMark === undefined ? null : (
					<span className={styles['machine']}>
						<WorkbenchMachineMarkText lineEnd mark={machineMark} />
					</span>
				)}
			</AccountHead>
			<p className={styles['facts']}>
				{plan === null ? name : `${name} · ${planName(plan)}`}
				{age === null ? null : (
					<>
						{' · '}
						<span className={styles['age']}>{age.words}</span>
					</>
				)}
			</p>
			{parts.length === 0 ? null : (
				<div className={styles['limits']}>
					{parts.map(({ models, windows }, part) => (
						<div key={models ?? ''} className={styles['part']}>
							{windows.map((window, place) => {
								const { minutes, span, used } = window;
								const end = usedUpAt(window, now);
								return (
									<div
										key={minutes}
										className={styles['limit']}
										data-scarce={isLimitScarce(used) ? '' : undefined}
									>
										<span className={styles['about']}>
											<span className={styles['name']}>
												{[
													...(models === null ? [] : [models]),
													formatAllowance(intl, minutes),
												].join(' · ')}
											</span>
											{span === null ? null : (
												<span className={styles['reset']}>
													{intl.formatMessage(workbenchMessages.limitsResets, {
														when: formatReset(intl, span.to, now),
													})}
												</span>
											)}
										</span>
										<LimitMeter
											half={shown ? ringHalf(account, part, place) : undefined}
											now={now}
											window={window}
										/>
										<span className={styles['share']}>{formatShare(intl, used)}</span>
										{end === null ? null : (
											<span className={styles['pace']}>
												{intl.formatMessage(workbenchMessages.limitsPace, {
													when: formatReset(intl, end, now),
												})}
											</span>
										)}
									</div>
								);
							})}
						</div>
					))}
				</div>
			)}
			{note === null ? null : (
				<p className={styles['note']} role='status'>
					{note}
				</p>
			)}
		</section>
	);
}
